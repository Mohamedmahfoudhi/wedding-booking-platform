import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ConfigService } from '@nestjs/config';
import {
  Payment,
  PaymentMethod,
  PaymentStatus,
  PaymentType,
} from '../../database/entities/payment.entity';
import { ProviderPayout, PayoutStatus } from '../../database/entities/provider-payout.entity';
import { Booking, BookingStatus } from '../../database/entities/booking.entity';
import { ProviderProfile } from '../../database/entities/provider-profile.entity';
import { StripeService } from './stripe.service';
import { NotificationsService } from '../notifications/notifications.service';
import { MailService } from '../mail/mail.service';
import { NotificationType } from '../../database/entities/notification.entity';
import { RecordPaymentDto } from './dto/record-payment.dto';

export interface BookingPaymentSummary {
  total: number;
  amountPaid: number;
  balanceDue: number;
  depositAmount: number | null;
  depositPaid: boolean;
  fullyPaid: boolean;
}

/** TND carries 3 decimals (millimes). */
const round3 = (value: number) => Math.round(value * 1000) / 1000;

const formatTND = (value: number) =>
  `${new Intl.NumberFormat('fr-TN', { maximumFractionDigits: 3 }).format(value)} TND`;

const todayLocal = () => {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
};

@Injectable()
export class PaymentsService {
  constructor(
    @InjectRepository(Payment)
    private readonly paymentRepository: Repository<Payment>,
    @InjectRepository(ProviderPayout)
    private readonly payoutRepository: Repository<ProviderPayout>,
    @InjectRepository(Booking)
    private readonly bookingRepository: Repository<Booking>,
    @InjectRepository(ProviderProfile)
    private readonly providerRepository: Repository<ProviderProfile>,
    private readonly stripeService: StripeService,
    private readonly configService: ConfigService,
    private readonly notificationsService: NotificationsService,
    private readonly mailService: MailService,
  ) {}

  async createPaymentIntent(
    bookingId: string,
    type: PaymentType,
    amount?: number,
  ): Promise<{ clientSecret: string; paymentId: string }> {
    const booking = await this.bookingRepository.findOne({
      where: { id: bookingId },
      relations: ['provider'],
    });

    if (!booking) {
      throw new NotFoundException('Booking not found');
    }

    // Calculate amount
    let paymentAmount: number;
    if (amount) {
      paymentAmount = amount;
    } else if (type === PaymentType.DEPOSIT && booking.depositAmount) {
      paymentAmount = Number(booking.depositAmount);
    } else if (type === PaymentType.REMAINING) {
      const paidAmount = await this.getPaidAmount(bookingId);
      paymentAmount = Number(booking.total) - paidAmount;
    } else {
      paymentAmount = Number(booking.total);
    }

    // Calculate commission
    const commissionRate = Number(booking.provider.commissionRate) / 100;
    const applicationFee = paymentAmount * commissionRate;

    // Create Stripe payment intent
    const paymentIntent = await this.stripeService.createPaymentIntent(
      paymentAmount,
      'TND',
      {
        bookingId,
        type,
      },
      booking.provider.stripeOnboarded ? booking.provider.stripeAccountId : undefined,
      booking.provider.stripeOnboarded ? applicationFee : undefined,
    );

    // Create payment record
    const payment = this.paymentRepository.create({
      bookingId,
      stripePaymentId: paymentIntent.id,
      amount: paymentAmount,
      currency: 'TND',
      type,
      method: PaymentMethod.ONLINE,
      status: PaymentStatus.PENDING,
    });

    await this.paymentRepository.save(payment);

    return {
      clientSecret: paymentIntent.client_secret || '',
      paymentId: payment.id,
    };
  }

  async handlePaymentSuccess(paymentIntentId: string): Promise<void> {
    const payment = await this.paymentRepository.findOne({
      where: { stripePaymentId: paymentIntentId },
    });

    if (!payment) {
      return;
    }

    payment.status = PaymentStatus.SUCCEEDED;
    await this.paymentRepository.save(payment);

    await this.recalculateBookingPayment(payment.bookingId);
  }

  async handlePaymentFailed(paymentIntentId: string): Promise<void> {
    const payment = await this.paymentRepository.findOne({
      where: { stripePaymentId: paymentIntentId },
    });

    if (payment) {
      payment.status = PaymentStatus.FAILED;
      await this.paymentRepository.save(payment);
    }
  }

  async processRefund(
    paymentId: string,
    amount?: number,
    reason?: string,
  ): Promise<Payment> {
    const payment = await this.paymentRepository.findOne({
      where: { id: paymentId },
    });

    if (!payment) {
      throw new NotFoundException('Payment not found');
    }

    if (payment.status !== PaymentStatus.SUCCEEDED) {
      throw new BadRequestException('Only successful payments can be refunded');
    }

    if (!payment.stripePaymentId) {
      throw new BadRequestException('No Stripe payment ID found');
    }

    const refund = await this.stripeService.createRefund(
      payment.stripePaymentId,
      amount,
      reason,
    );

    const refundAmount = amount || Number(payment.amount);
    payment.refundAmount = refundAmount;
    payment.refundReason = reason || '';
    payment.status = refundAmount >= Number(payment.amount)
      ? PaymentStatus.REFUNDED
      : PaymentStatus.PARTIALLY_REFUNDED;

    return this.paymentRepository.save(payment);
  }

  async getPaymentsByBooking(bookingId: string): Promise<Payment[]> {
    return this.paymentRepository.find({
      where: { bookingId },
      order: { createdAt: 'DESC' },
    });
  }

  /** Money actually kept: successful payments minus any refunded part. */
  async getPaidAmount(bookingId: string): Promise<number> {
    const result = await this.paymentRepository
      .createQueryBuilder('payment')
      .select('COALESCE(SUM(payment.amount - COALESCE(payment.refundAmount, 0)), 0)', 'total')
      .where('payment.bookingId = :bookingId', { bookingId })
      .andWhere('payment.status IN (:...statuses)', {
        statuses: [PaymentStatus.SUCCEEDED, PaymentStatus.PARTIALLY_REFUNDED],
      })
      .getRawOne<{ total: string }>();

    return round3(Number(result?.total) || 0);
  }

  /**
   * Recomputes a booking's amountPaid / depositPaid / fullyPaid from its
   * payments. Call after any payment is added, removed, settled or refunded.
   */
  async recalculateBookingPayment(bookingId: string): Promise<BookingPaymentSummary> {
    const booking = await this.bookingRepository.findOne({ where: { id: bookingId } });
    if (!booking) {
      throw new NotFoundException('Booking not found');
    }

    const amountPaid = await this.getPaidAmount(bookingId);
    const total = Number(booking.total);
    const deposit = booking.depositAmount != null ? Number(booking.depositAmount) : null;

    const depositPaid = deposit && deposit > 0 ? amountPaid >= deposit : amountPaid > 0;
    const fullyPaid = total > 0 && amountPaid >= total;

    await this.bookingRepository.update(bookingId, { amountPaid, depositPaid, fullyPaid });

    return {
      total,
      amountPaid,
      balanceDue: round3(Math.max(0, total - amountPaid)),
      depositAmount: deposit,
      depositPaid,
      fullyPaid,
    };
  }

  /** Loads a booking and checks it belongs to the provider (404 otherwise). */
  private async getProviderBooking(bookingId: string, providerId: string): Promise<Booking> {
    const booking = await this.bookingRepository.findOne({
      where: { id: bookingId },
      relations: ['service', 'provider', 'client'],
    });
    if (!booking || booking.providerId !== providerId) {
      throw new NotFoundException('Booking not found');
    }
    return booking;
  }

  async getProviderBookingPayments(
    bookingId: string,
    providerId: string,
  ): Promise<{ payments: Payment[]; summary: BookingPaymentSummary }> {
    await this.getProviderBooking(bookingId, providerId);
    return this.getPaymentsWithSummary(bookingId);
  }

  async getPaymentsWithSummary(
    bookingId: string,
  ): Promise<{ payments: Payment[]; summary: BookingPaymentSummary }> {
    const [payments, summary] = await Promise.all([
      this.paymentRepository.find({
        where: { bookingId },
        order: { paidAt: 'DESC', createdAt: 'DESC' },
      }),
      this.recalculateBookingPayment(bookingId),
    ]);
    return { payments, summary };
  }

  /** Payments of a booking, for its client or its provider only. */
  async getPaymentsForUser(
    bookingId: string,
    userId: string,
  ): Promise<{ payments: Payment[]; summary: BookingPaymentSummary }> {
    const booking = await this.bookingRepository.findOne({
      where: { id: bookingId },
      relations: ['provider'],
    });
    if (!booking || (booking.clientId !== userId && booking.provider?.userId !== userId)) {
      throw new NotFoundException('Booking not found');
    }
    return this.getPaymentsWithSummary(bookingId);
  }

  async recordOfflinePayment(
    bookingId: string,
    providerId: string,
    recordedById: string,
    dto: RecordPaymentDto,
    options: { emailWalkInClient?: boolean } = {},
  ): Promise<{ payment: Payment; summary: BookingPaymentSummary }> {
    const booking = await this.getProviderBooking(bookingId, providerId);

    if (booking.status === BookingStatus.CANCELLED) {
      throw new BadRequestException('Payments cannot be recorded on a cancelled booking');
    }

    const total = Number(booking.total);
    const alreadyPaid = await this.getPaidAmount(bookingId);
    const balanceDue = round3(total - alreadyPaid);
    const amount = round3(dto.amount);

    if (amount > balanceDue) {
      throw new BadRequestException(
        balanceDue <= 0
          ? 'This booking is already paid in full'
          : `The amount is more than the balance due (${formatTND(balanceDue)})`,
      );
    }

    const type =
      alreadyPaid > 0
        ? PaymentType.REMAINING
        : amount >= total
          ? PaymentType.FULL
          : PaymentType.DEPOSIT;

    const payment = await this.paymentRepository.save(
      this.paymentRepository.create({
        bookingId,
        amount,
        currency: 'TND',
        type,
        status: PaymentStatus.SUCCEEDED,
        method: dto.method,
        paidAt: dto.paidAt ? dto.paidAt.slice(0, 10) : todayLocal(),
        reference: dto.reference?.trim() || null,
        note: dto.note?.trim() || null,
        recordedById,
      }),
    );

    const summary = await this.recalculateBookingPayment(bookingId);

    if (booking.clientId) {
      await this.notificationsService.create(
        booking.clientId,
        NotificationType.PAYMENT_RECEIVED,
        'Payment received',
        `${booking.provider.businessName} received your payment of ${formatTND(amount)} for ${booking.service.name}. ` +
          (summary.balanceDue > 0
            ? `Balance due: ${formatTND(summary.balanceDue)}.`
            : 'Your booking is paid in full.'),
        { bookingId, paymentId: payment.id },
      );
    } else if (booking.clientEmail && options.emailWalkInClient !== false) {
      // Walk-in client without an account: email the receipt.
      this.mailService.send({
        to: booking.clientEmail,
        subject: `Payment received — ${booking.provider.businessName}`,
        name: booking.clientName,
        paragraphs: [
          `${booking.provider.businessName} received your payment of ${formatTND(amount)} for ${booking.service.name} (booking ${booking.bookingNumber}).`,
          summary.balanceDue > 0
            ? `Paid so far: ${formatTND(summary.amountPaid)}. Balance due: ${formatTND(summary.balanceDue)}.`
            : 'Your booking is now paid in full. Thank you!',
        ],
      });
    }

    return { payment, summary };
  }

  /** Removes an offline payment recorded by mistake. Online payments must be refunded instead. */
  async removeOfflinePayment(
    bookingId: string,
    paymentId: string,
    providerId: string,
  ): Promise<BookingPaymentSummary> {
    await this.getProviderBooking(bookingId, providerId);

    const payment = await this.paymentRepository.findOne({
      where: { id: paymentId, bookingId },
    });
    if (!payment) {
      throw new NotFoundException('Payment not found');
    }
    if (payment.method === PaymentMethod.ONLINE || payment.stripePaymentId) {
      throw new BadRequestException('Online payments cannot be removed; refund them instead');
    }

    await this.paymentRepository.remove(payment);
    return this.recalculateBookingPayment(bookingId);
  }

  /** One payment with its booking, for a printable receipt. */
  async getProviderPaymentReceipt(
    bookingId: string,
    paymentId: string,
    providerId: string,
  ): Promise<{ payment: Payment; booking: Booking; summary: BookingPaymentSummary }> {
    const booking = await this.getProviderBooking(bookingId, providerId);
    const payment = await this.paymentRepository.findOne({
      where: { id: paymentId, bookingId },
    });
    if (!payment) {
      throw new NotFoundException('Payment not found');
    }
    const summary = await this.recalculateBookingPayment(bookingId);
    return { payment, booking, summary };
  }

  // Provider Stripe Connect
  async createProviderStripeAccount(
    providerId: string,
    email: string,
  ): Promise<{ accountId: string; accountLinkUrl: string }> {
    const account = await this.stripeService.createConnectAccount(email);

    await this.providerRepository.update(providerId, {
      stripeAccountId: account.id,
      stripeOnboarded: false,
    });

    const frontendUrl = this.configService.get('FRONTEND_URL');
    const accountLink = await this.stripeService.createAccountLink(
      account.id,
      `${frontendUrl}/provider/stripe/refresh`,
      `${frontendUrl}/provider/stripe/complete`,
    );

    return {
      accountId: account.id,
      accountLinkUrl: accountLink.url,
    };
  }

  async getProviderStripeStatus(providerId: string): Promise<{
    onboarded: boolean;
    accountId: string | null;
    dashboardUrl?: string;
  }> {
    const provider = await this.providerRepository.findOne({
      where: { id: providerId },
    });

    if (!provider) {
      throw new NotFoundException('Provider not found');
    }

    if (!provider.stripeAccountId) {
      return { onboarded: false, accountId: null };
    }

    const account = await this.stripeService.getAccount(provider.stripeAccountId);

    // Update onboarded status
    if (account.details_submitted && !provider.stripeOnboarded) {
      await this.providerRepository.update(providerId, {
        stripeOnboarded: true,
      });
    }

    let dashboardUrl: string | undefined;
    if (account.details_submitted) {
      const loginLink = await this.stripeService.createLoginLink(provider.stripeAccountId);
      dashboardUrl = loginLink.url;
    }

    return {
      onboarded: account.details_submitted || false,
      accountId: provider.stripeAccountId,
      dashboardUrl,
    };
  }

  // Payouts
  async getProviderPayouts(
    providerId: string,
    page = 1,
    limit = 10,
  ): Promise<{ payouts: ProviderPayout[]; total: number }> {
    const [payouts, total] = await this.payoutRepository.findAndCount({
      where: { providerId },
      relations: ['booking'],
      skip: (page - 1) * limit,
      take: limit,
      order: { createdAt: 'DESC' },
    });

    return { payouts, total };
  }

  async createPayout(
    bookingId: string,
    amount: number,
    commission: number,
  ): Promise<ProviderPayout> {
    const booking = await this.bookingRepository.findOne({
      where: { id: bookingId },
      relations: ['provider'],
    });

    if (!booking) {
      throw new NotFoundException('Booking not found');
    }

    const netAmount = amount - commission;

    const payout = this.payoutRepository.create({
      providerId: booking.providerId,
      bookingId,
      amount,
      commission,
      netAmount,
      status: PayoutStatus.PENDING,
    });

    return this.payoutRepository.save(payout);
  }
}
