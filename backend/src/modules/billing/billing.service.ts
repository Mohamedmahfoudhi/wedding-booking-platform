import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Cron } from '@nestjs/schedule';
import { In, LessThan, MoreThanOrEqual, Not, QueryFailedError, Repository } from 'typeorm';
import { PlanCode, SubscriptionPlan } from '../../database/entities/subscription-plan.entity';
import {
  InvoiceKind,
  InvoiceStatus,
  VendorInvoice,
} from '../../database/entities/vendor-invoice.entity';
import { PlatformSetting } from '../../database/entities/platform-setting.entity';
import { ProviderProfile } from '../../database/entities/provider-profile.entity';
import { Service, ServiceStatus } from '../../database/entities/service.entity';
import { NotificationType } from '../../database/entities/notification.entity';
import { NotificationsService } from '../notifications/notifications.service';

export const SUBSCRIPTION_MONTH_OPTIONS = [1, 3, 6, 12] as const;
export const MAX_FEATURED_WEEKS = 8;

/**
 * Placeholder plans created on first start. Every value is editable by an
 * admin (Admin → Billing); these only make the feature usable out of the box.
 */
const DEFAULT_PLANS: Partial<SubscriptionPlan>[] = [
  {
    code: PlanCode.FREE,
    name: 'Free',
    description: 'Get listed on WeddingBook.',
    priceMonthly: 0,
    maxServices: 1,
    maxPhotosPerService: 5,
    searchBoost: 0,
    displayOrder: 0,
  },
  {
    code: PlanCode.PRO,
    name: 'Pro',
    description: 'More services and photos, and a boost in search.',
    priceMonthly: 49,
    maxServices: 5,
    maxPhotosPerService: 15,
    searchBoost: 1,
    displayOrder: 1,
  },
  {
    code: PlanCode.PREMIUM,
    name: 'Premium',
    description: 'Unlimited services and top placement in search.',
    priceMonthly: 99,
    maxServices: null,
    maxPhotosPerService: 30,
    searchBoost: 2,
    displayOrder: 2,
  },
];

export interface BillingSettings {
  featuredWeeklyPrice: number;
  featuredSlots: number;
  paymentInstructions: string;
}

const DEFAULT_SETTINGS: BillingSettings = {
  featuredWeeklyPrice: 30,
  featuredSlots: 6,
  paymentInstructions:
    'Payment instructions have not been set yet. Please contact the WeddingBook team to pay this invoice.',
};

const pad = (n: number) => String(n).padStart(2, '0');
const toDateString = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const today = () => toDateString(new Date());
const parseDate = (value: string) => {
  const [y, m, d] = value.slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d);
};
const addDays = (value: string, days: number) => {
  const d = parseDate(value);
  d.setDate(d.getDate() + days);
  return toDateString(d);
};
const addMonths = (value: string, months: number) => {
  const d = parseDate(value);
  d.setMonth(d.getMonth() + months);
  return toDateString(d);
};
const round3 = (n: number) => Math.round(n * 1000) / 1000;
const formatTND = (n: number) =>
  `${new Intl.NumberFormat('fr-TN', { maximumFractionDigits: 3 }).format(n)} TND`;

@Injectable()
export class BillingService implements OnModuleInit {
  private readonly logger = new Logger(BillingService.name);

  constructor(
    @InjectRepository(SubscriptionPlan)
    private readonly planRepository: Repository<SubscriptionPlan>,
    @InjectRepository(VendorInvoice)
    private readonly invoiceRepository: Repository<VendorInvoice>,
    @InjectRepository(PlatformSetting)
    private readonly settingRepository: Repository<PlatformSetting>,
    @InjectRepository(ProviderProfile)
    private readonly providerRepository: Repository<ProviderProfile>,
    @InjectRepository(Service)
    private readonly serviceRepository: Repository<Service>,
    private readonly notificationsService: NotificationsService,
  ) {}

  async onModuleInit(): Promise<void> {
    // Create the placeholder plans once; never overwrite admin edits.
    for (const plan of DEFAULT_PLANS) {
      const exists = await this.planRepository.findOne({ where: { code: plan.code } });
      if (!exists) {
        await this.planRepository.save(this.planRepository.create(plan));
      }
    }
  }

  // ---------------------------------------------------------------- plans

  async listPlans(activeOnly = false): Promise<SubscriptionPlan[]> {
    return this.planRepository.find({
      where: activeOnly ? { isActive: true } : {},
      order: { displayOrder: 'ASC' },
    });
  }

  async updatePlan(code: string, changes: Partial<SubscriptionPlan>): Promise<SubscriptionPlan> {
    const plan = await this.planRepository.findOne({ where: { code: code as PlanCode } });
    if (!plan) throw new NotFoundException('Plan not found');
    if (plan.code === PlanCode.FREE && changes.isActive === false) {
      throw new BadRequestException('The free plan cannot be deactivated');
    }
    Object.assign(plan, changes);
    const saved = await this.planRepository.save(plan);

    // Keep the search boost of current subscribers in line with the plan.
    if (changes.searchBoost !== undefined) {
      await this.providerRepository
        .createQueryBuilder()
        .update()
        .set({ searchRank: saved.searchBoost })
        .where('planCode = :code', { code: saved.code })
        .andWhere('planExpiresAt >= :today', { today: today() })
        .execute();
    }
    return saved;
  }

  /** The plan a provider is entitled to today (free once a paid plan has expired). */
  async getEffectivePlan(provider: ProviderProfile): Promise<SubscriptionPlan> {
    const active =
      provider.planCode !== PlanCode.FREE &&
      provider.planExpiresAt != null &&
      provider.planExpiresAt.slice(0, 10) >= today();
    const code = active ? provider.planCode : PlanCode.FREE;
    const plan =
      (await this.planRepository.findOne({ where: { code: code as PlanCode } })) ??
      (await this.planRepository.findOne({ where: { code: PlanCode.FREE } }));
    if (!plan) throw new NotFoundException('Plans are not configured');
    return plan;
  }

  private async getProvider(providerId: string): Promise<ProviderProfile> {
    const provider = await this.providerRepository.findOne({ where: { id: providerId } });
    if (!provider) throw new NotFoundException('Provider not found');
    return provider;
  }

  // ---------------------------------------------------------------- limits

  /** Throws when the provider's plan doesn't allow one more service. */
  async assertCanAddService(providerId: string): Promise<void> {
    const plan = await this.getEffectivePlan(await this.getProvider(providerId));
    if (plan.maxServices == null) return;
    const count = await this.serviceRepository.count({ where: { providerId } });
    if (count >= plan.maxServices) {
      throw new ForbiddenException(
        `Your ${plan.name} plan allows ${plan.maxServices} service${plan.maxServices > 1 ? 's' : ''}. Upgrade your plan to add more.`,
      );
    }
  }

  /** Throws when a service would carry more photos than the plan allows. */
  async assertPhotoLimit(providerId: string, photoCount: number): Promise<void> {
    const plan = await this.getEffectivePlan(await this.getProvider(providerId));
    if (plan.maxPhotosPerService != null && photoCount > plan.maxPhotosPerService) {
      throw new ForbiddenException(
        `Your ${plan.name} plan allows ${plan.maxPhotosPerService} photos per service. Remove some photos or upgrade your plan.`,
      );
    }
  }

  // ---------------------------------------------------------------- settings

  async getSettings(): Promise<BillingSettings> {
    const rows = await this.settingRepository.find({
      where: { key: In(Object.keys(DEFAULT_SETTINGS)) },
    });
    const settings = { ...DEFAULT_SETTINGS };
    for (const row of rows) {
      (settings as Record<string, unknown>)[row.key] = row.value;
    }
    return settings;
  }

  async updateSettings(changes: Partial<BillingSettings>): Promise<BillingSettings> {
    for (const [key, value] of Object.entries(changes)) {
      if (value === undefined || !(key in DEFAULT_SETTINGS)) continue;
      await this.settingRepository.save({ key, value });
    }
    return this.getSettings();
  }

  // ---------------------------------------------------------------- invoices

  /** Next sequential number for the current year: INV-2026-0001. */
  private async nextInvoiceNumber(): Promise<string> {
    const prefix = `INV-${new Date().getFullYear()}-`;
    const last = await this.invoiceRepository
      .createQueryBuilder('invoice')
      .select('MAX(invoice.number)', 'max')
      .where('invoice.number LIKE :prefix', { prefix: `${prefix}%` })
      .getRawOne<{ max: string | null }>();
    const next = last?.max ? Number(last.max.slice(prefix.length)) + 1 : 1;
    return `${prefix}${String(next).padStart(4, '0')}`;
  }

  /** Saves a new invoice with a fresh number, retrying if two requests race for one. */
  private async createInvoice(data: Partial<VendorInvoice>): Promise<VendorInvoice> {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        return await this.invoiceRepository.save(
          this.invoiceRepository.create({ ...data, number: await this.nextInvoiceNumber() }),
        );
      } catch (error) {
        const duplicate =
          error instanceof QueryFailedError &&
          (error as QueryFailedError & { code?: string }).code === '23505';
        if (!duplicate || attempt === 2) throw error;
      }
    }
    throw new Error('unreachable');
  }

  async requestSubscription(
    providerId: string,
    planCode: string,
    months: number,
  ): Promise<VendorInvoice> {
    if (!(SUBSCRIPTION_MONTH_OPTIONS as readonly number[]).includes(months)) {
      throw new BadRequestException(`Choose ${SUBSCRIPTION_MONTH_OPTIONS.join(', ')} months`);
    }
    const plan = await this.planRepository.findOne({ where: { code: planCode as PlanCode } });
    if (!plan || !plan.isActive) throw new NotFoundException('Plan not available');
    if (Number(plan.priceMonthly) <= 0) {
      throw new BadRequestException('The free plan needs no invoice');
    }

    // One open subscription request at a time: replace any previous one.
    await this.invoiceRepository.update(
      { providerId, kind: InvoiceKind.SUBSCRIPTION, status: InvoiceStatus.PENDING },
      { status: InvoiceStatus.CANCELLED },
    );

    return this.createInvoice({
      providerId,
      kind: InvoiceKind.SUBSCRIPTION,
      status: InvoiceStatus.PENDING,
      description: `${plan.name} plan — ${months} month${months > 1 ? 's' : ''}`,
      amount: round3(Number(plan.priceMonthly) * months),
      planCode: plan.code,
      months,
    });
  }

  /** Paid featured placements overlapping a period (optionally excluding one invoice). */
  private async countFeaturedOverlapping(
    startsOn: string,
    endsOn: string,
    excludeInvoiceId?: string,
  ): Promise<number> {
    const query = this.invoiceRepository
      .createQueryBuilder('invoice')
      .where('invoice.kind = :kind', { kind: InvoiceKind.FEATURED })
      .andWhere('invoice.status = :status', { status: InvoiceStatus.PAID })
      .andWhere('invoice.startsOn <= :endsOn', { endsOn })
      .andWhere('invoice.endsOn >= :startsOn', { startsOn });
    if (excludeInvoiceId) query.andWhere('invoice.id != :id', { id: excludeInvoiceId });
    return query.getCount();
  }

  async requestFeatured(
    providerId: string,
    serviceId: string,
    startsOn: string,
    weeks: number,
  ): Promise<VendorInvoice> {
    if (!Number.isInteger(weeks) || weeks < 1 || weeks > MAX_FEATURED_WEEKS) {
      throw new BadRequestException(`Choose between 1 and ${MAX_FEATURED_WEEKS} weeks`);
    }
    const start = startsOn.slice(0, 10);
    if (start < today()) throw new BadRequestException('The start date is in the past');

    const service = await this.serviceRepository.findOne({ where: { id: serviceId, providerId } });
    if (!service) throw new NotFoundException('Service not found');
    if (service.status !== ServiceStatus.APPROVED || !service.isActive) {
      throw new BadRequestException('Only approved, visible services can be featured');
    }

    const settings = await this.getSettings();
    const end = addDays(start, weeks * 7 - 1);
    if ((await this.countFeaturedOverlapping(start, end)) >= settings.featuredSlots) {
      throw new BadRequestException(
        'All featured slots are taken for these dates. Try a later start date.',
      );
    }

    return this.createInvoice({
      providerId,
      kind: InvoiceKind.FEATURED,
      status: InvoiceStatus.PENDING,
      description: `Featured placement — ${service.name} — ${weeks} week${weeks > 1 ? 's' : ''}`,
      amount: round3(Number(settings.featuredWeeklyPrice) * weeks),
      serviceId,
      startsOn: start,
      endsOn: end,
    });
  }

  async cancelInvoice(invoiceId: string, providerId?: string): Promise<VendorInvoice> {
    const invoice = await this.invoiceRepository.findOne({ where: { id: invoiceId } });
    if (!invoice || (providerId && invoice.providerId !== providerId)) {
      throw new NotFoundException('Invoice not found');
    }
    if (invoice.status !== InvoiceStatus.PENDING) {
      throw new BadRequestException('Only unpaid invoices can be cancelled');
    }
    invoice.status = InvoiceStatus.CANCELLED;
    return this.invoiceRepository.save(invoice);
  }

  /** Admin: the vendor paid (transfer or cash). Activates the plan or the placement. */
  async markInvoicePaid(
    invoiceId: string,
    payment: { method: string; reference?: string; paidAt?: string },
  ): Promise<VendorInvoice> {
    const invoice = await this.invoiceRepository.findOne({ where: { id: invoiceId } });
    if (!invoice) throw new NotFoundException('Invoice not found');
    if (invoice.status !== InvoiceStatus.PENDING) {
      throw new BadRequestException('Only unpaid invoices can be marked as paid');
    }

    if (invoice.kind === InvoiceKind.FEATURED) {
      const settings = await this.getSettings();
      const overlapping = await this.countFeaturedOverlapping(invoice.startsOn!, invoice.endsOn!, invoice.id);
      if (overlapping >= settings.featuredSlots) {
        throw new BadRequestException(
          'All featured slots are now taken for these dates. Cancel this invoice or raise the number of slots.',
        );
      }
    }

    invoice.status = InvoiceStatus.PAID;
    invoice.paidAt = payment.paidAt ? new Date(payment.paidAt) : new Date();
    invoice.paymentMethod = payment.method;
    invoice.paymentReference = payment.reference?.trim() || null;
    await this.invoiceRepository.save(invoice);

    const provider = await this.getProvider(invoice.providerId);
    if (invoice.kind === InvoiceKind.SUBSCRIPTION) {
      await this.activateSubscription(provider, invoice);
    } else if (invoice.serviceId) {
      await this.syncFeaturedService(invoice.serviceId);
      await this.notificationsService.create(
        provider.userId,
        NotificationType.SYSTEM_UPDATE,
        'Featured placement confirmed',
        `Payment received (${invoice.number}). Your service is featured from ${invoice.startsOn} to ${invoice.endsOn}.`,
        { kind: 'featured_paid', invoiceId: invoice.id, serviceId: invoice.serviceId },
      );
    }
    return invoice;
  }

  private async activateSubscription(provider: ProviderProfile, invoice: VendorInvoice): Promise<void> {
    const plan = await this.planRepository.findOne({ where: { code: invoice.planCode as PlanCode } });
    if (!plan) throw new NotFoundException('Plan not found');

    // Renewing the same plan extends it; a different plan starts today.
    const current = provider.planExpiresAt?.slice(0, 10);
    const renewing = provider.planCode === plan.code && current != null && current >= today();
    const from = renewing ? current! : today();
    const expiresAt = addMonths(from, invoice.months ?? 1);

    await this.providerRepository.update(provider.id, {
      planCode: plan.code,
      planExpiresAt: expiresAt,
      searchRank: plan.searchBoost,
    });

    await this.notificationsService.create(
      provider.userId,
      NotificationType.SYSTEM_UPDATE,
      `${plan.name} plan active`,
      `Payment received (${invoice.number}, ${formatTND(Number(invoice.amount))}). Your ${plan.name} plan is active until ${expiresAt}.`,
      { kind: 'subscription_paid', invoiceId: invoice.id, planCode: plan.code },
    );
  }

  /** Sets service.featuredUntil from the paid placements running today (or clears it). */
  async syncFeaturedService(serviceId: string): Promise<void> {
    const day = today();
    const running = await this.invoiceRepository.find({
      where: {
        serviceId,
        kind: InvoiceKind.FEATURED,
        status: InvoiceStatus.PAID,
        startsOn: LessThan(addDays(day, 1)),
        endsOn: MoreThanOrEqual(day),
      },
    });
    const featuredUntil = running.reduce<string | null>(
      (latest, inv) => (latest == null || inv.endsOn! > latest ? inv.endsOn! : latest),
      null,
    );
    await this.serviceRepository.update(serviceId, { featuredUntil });
  }

  // ---------------------------------------------------------------- daily job

  /**
   * Every night: expire ended plans, warn plans ending in 7 days, and start or
   * end featured placements.
   */
  @Cron('5 0 * * *')
  async runDailyMaintenance(): Promise<{ expiredPlans: number; remindedPlans: number; featuredServices: number }> {
    const day = today();

    // 1. Expired paid plans fall back to free.
    const expired = await this.providerRepository.find({
      where: { planCode: Not(PlanCode.FREE), planExpiresAt: LessThan(day) },
    });
    for (const provider of expired) {
      await this.providerRepository.update(provider.id, {
        planCode: PlanCode.FREE,
        planExpiresAt: null,
        searchRank: 0,
      });
      await this.notificationsService.create(
        provider.userId,
        NotificationType.SYSTEM_UPDATE,
        'Your plan has ended',
        'Your paid plan has ended and your account is back on the Free plan. Renew it from Plan & billing.',
        { kind: 'plan_expired' },
      );
    }

    // 2. Plans ending in 7 days get a reminder.
    const endingSoon = await this.providerRepository.find({
      where: { planCode: Not(PlanCode.FREE), planExpiresAt: addDays(day, 7) },
    });
    for (const provider of endingSoon) {
      await this.notificationsService.create(
        provider.userId,
        NotificationType.SYSTEM_UPDATE,
        'Your plan ends in 7 days',
        `Your plan ends on ${provider.planExpiresAt}. Renew it from Plan & billing to keep your benefits.`,
        { kind: 'plan_ending' },
      );
    }

    // 3. Featured placements: services whose placement started, ended or changed.
    const touched = await this.serviceRepository
      .createQueryBuilder('service')
      .select('service.id', 'id')
      .where('service.featuredUntil IS NOT NULL')
      .getRawMany<{ id: string }>();
    const starting = await this.invoiceRepository.find({
      where: {
        kind: InvoiceKind.FEATURED,
        status: InvoiceStatus.PAID,
        startsOn: LessThan(addDays(day, 1)),
        endsOn: MoreThanOrEqual(day),
      },
    });
    const serviceIds = new Set([
      ...touched.map((row) => row.id),
      ...starting.map((inv) => inv.serviceId).filter((id): id is string => !!id),
    ]);
    for (const serviceId of serviceIds) {
      await this.syncFeaturedService(serviceId);
    }

    this.logger.log(
      `Billing maintenance: ${expired.length} plan(s) expired, ${endingSoon.length} reminder(s), ${serviceIds.size} featured service(s) synced`,
    );
    return { expiredPlans: expired.length, remindedPlans: endingSoon.length, featuredServices: serviceIds.size };
  }

  // ---------------------------------------------------------------- views

  async getProviderOverview(providerId: string) {
    const provider = await this.getProvider(providerId);
    const [plan, plans, settings, invoices, serviceCount] = await Promise.all([
      this.getEffectivePlan(provider),
      this.listPlans(true),
      this.getSettings(),
      this.invoiceRepository.find({
        where: { providerId },
        relations: ['service'],
        order: { createdAt: 'DESC' },
        take: 50,
      }),
      this.serviceRepository.count({ where: { providerId } }),
    ]);

    return {
      plan,
      planExpiresAt: plan.code === PlanCode.FREE ? null : provider.planExpiresAt,
      plans,
      usage: { services: serviceCount, maxServices: plan.maxServices },
      invoices,
      featured: {
        weeklyPrice: Number(settings.featuredWeeklyPrice),
        maxWeeks: MAX_FEATURED_WEEKS,
      },
      monthOptions: SUBSCRIPTION_MONTH_OPTIONS,
      paymentInstructions: settings.paymentInstructions,
    };
  }

  async listInvoices(status: InvoiceStatus | undefined, page: number, limit: number) {
    const [invoices, total] = await this.invoiceRepository.findAndCount({
      where: status ? { status } : {},
      relations: ['provider', 'service'],
      // Pending first (oldest first: who's been waiting longest), then the rest.
      order: status === InvoiceStatus.PENDING ? { createdAt: 'ASC' } : { createdAt: 'DESC' },
      skip: (page - 1) * limit,
      take: limit,
    });
    return { invoices, total };
  }

  async getAdminSummary() {
    const monthStart = new Date();
    monthStart.setDate(1);
    monthStart.setHours(0, 0, 0, 0);

    const [paidThisMonth, pending, byPlan] = await Promise.all([
      this.invoiceRepository
        .createQueryBuilder('invoice')
        .select('COALESCE(SUM(invoice.amount), 0)', 'total')
        .where('invoice.status = :status', { status: InvoiceStatus.PAID })
        .andWhere('invoice.paidAt >= :monthStart', { monthStart })
        .getRawOne<{ total: string }>(),
      this.invoiceRepository
        .createQueryBuilder('invoice')
        .select('COUNT(*)', 'count')
        .addSelect('COALESCE(SUM(invoice.amount), 0)', 'total')
        .where('invoice.status = :status', { status: InvoiceStatus.PENDING })
        .getRawOne<{ count: string; total: string }>(),
      this.providerRepository
        .createQueryBuilder('provider')
        .select('provider.planCode', 'planCode')
        .addSelect('COUNT(*)', 'count')
        .where('provider.planCode != :free', { free: PlanCode.FREE })
        .andWhere('provider.planExpiresAt >= :today', { today: today() })
        .groupBy('provider.planCode')
        .getRawMany<{ planCode: string; count: string }>(),
    ]);

    return {
      revenueThisMonth: Number(paidThisMonth?.total ?? 0),
      pendingInvoices: Number(pending?.count ?? 0),
      pendingAmount: Number(pending?.total ?? 0),
      activeSubscriptions: Object.fromEntries(byPlan.map((row) => [row.planCode, Number(row.count)])),
    };
  }
}
