import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, Between, In } from 'typeorm';
import {
  Booking,
  BookingAddon,
  BookingStatus,
  BookingSource,
  CancelledBy,
} from '../../database/entities/booking.entity';
import { PriceType, Service } from '../../database/entities/service.entity';
import { ServicePackage } from '../../database/entities/service-package.entity';
import { Payment, PaymentStatus } from '../../database/entities/payment.entity';
import { ProviderProfile } from '../../database/entities/provider-profile.entity';
import { AvailabilityService } from '../availability/availability.service';
import { NotificationsService } from '../notifications/notifications.service';
import { MailService } from '../mail/mail.service';
import { NotificationType } from '../../database/entities/notification.entity';
import { CreateBookingDto } from './dto/create-booking.dto';
import { UpdateBookingDto } from './dto/update-booking.dto';

@Injectable()
export class BookingsService {
  constructor(
    @InjectRepository(Booking)
    private readonly bookingRepository: Repository<Booking>,
    @InjectRepository(Service)
    private readonly serviceRepository: Repository<Service>,
    @InjectRepository(ProviderProfile)
    private readonly providerRepository: Repository<ProviderProfile>,
    @InjectRepository(ServicePackage)
    private readonly packageRepository: Repository<ServicePackage>,
    private readonly availabilityService: AvailabilityService,
    private readonly notificationsService: NotificationsService,
    private readonly mailService: MailService,
  ) {}

  private generateBookingNumber(): string {
    const timestamp = Date.now().toString(36).toUpperCase();
    const random = Math.random().toString(36).substring(2, 6).toUpperCase();
    return `WB-${timestamp}-${random}`;
  }

  /** TND amounts carry 3 decimals (millimes). */
  private round(amount: number): number {
    return Math.round(amount * 1000) / 1000;
  }

  private sumPrice(basePrice: number, addons: BookingAddon[]): number {
    return this.round(
      addons.reduce((sum, addon) => sum + addon.price, basePrice),
    );
  }

  /** Length of a booked slot in hours; an end at or before the start runs past midnight. */
  private bookedHours(startTime?: string, endTime?: string): number | null {
    if (!startTime || !endTime) return null;
    const toMinutes = (value: string) => {
      const [h, m] = value.split(':').map(Number);
      return h * 60 + (m || 0);
    };
    let minutes = toMinutes(endTime) - toMinutes(startTime);
    if (minutes <= 0) minutes += 24 * 60;
    return minutes / 60;
  }

  /**
   * The service's own price for this booking: hourly services are charged per
   * booked hour, everything else once.
   */
  private servicePrice(service: Service, startTime?: string, endTime?: string): number {
    const base = Number(service.basePrice);
    if (service.priceType !== PriceType.HOURLY) return base;
    const hours = this.bookedHours(startTime, endTime);
    return hours == null ? base : this.round(base * hours);
  }

  private collectPackageIds(dto: CreateBookingDto): string[] {
    const ids = [...(dto.packageIds ?? [])];
    if (dto.packageId) ids.push(dto.packageId);
    return [...new Set(ids)];
  }

  /**
   * Loads the requested add-ons and checks they belong to the service, so a
   * client can't attach another service's (or a deleted) package.
   */
  private async resolveAddons(
    serviceId: string,
    packageIds: string[],
  ): Promise<BookingAddon[]> {
    if (packageIds.length === 0) return [];

    const packages = await this.packageRepository.find({
      where: { id: In(packageIds), serviceId, isActive: true },
      order: { displayOrder: 'ASC' },
    });

    if (packages.length !== packageIds.length) {
      throw new BadRequestException(
        'One or more add-ons are not available for this service',
      );
    }

    return packages.map((pkg) => ({
      id: pkg.id,
      name: pkg.name,
      price: Number(pkg.price),
    }));
  }

  async create(
    clientId: string,
    createDto: CreateBookingDto,
  ): Promise<Booking> {
    // Get service details
    const service = await this.serviceRepository.findOne({
      where: { id: createDto.serviceId },
      relations: ['provider'],
    });

    if (!service) {
      throw new NotFoundException('Service not found');
    }

    const eventDate = new Date(createDto.eventDate);

    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    const todayKey = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
    if (createDto.eventDate.slice(0, 10) < todayKey) {
      throw new BadRequestException('The event date is in the past');
    }

    // Check availability
    const isAvailable = await this.availabilityService.checkAvailability(
      createDto.serviceId,
      eventDate,
      createDto.startTime,
      createDto.endTime,
    );

    if (!isAvailable) {
      throw new BadRequestException('Selected date/time is not available');
    }

    // Guest count must fit the service's capacity when it declares one
    if (createDto.guestCount != null) {
      if (service.capacityMax != null && createDto.guestCount > service.capacityMax) {
        throw new BadRequestException(`This service hosts up to ${service.capacityMax} guests`);
      }
      if (service.capacityMin != null && createDto.guestCount < service.capacityMin) {
        throw new BadRequestException(`This service requires at least ${service.capacityMin} guests`);
      }
    }

    // Price is always computed server-side from the service and its add-ons.
    // Client-sent discount/deposit values are ignored on marketplace bookings.
    const addons = await this.resolveAddons(
      service.id,
      this.collectPackageIds(createDto),
    );
    if (service.priceType === PriceType.HOURLY && (!createDto.startTime || !createDto.endTime)) {
      throw new BadRequestException('Choose a start and end time for this service');
    }
    const subtotal = this.sumPrice(
      this.servicePrice(service, createDto.startTime, createDto.endTime),
      addons,
    );
    const total = subtotal;

    // Create booking
    const booking = this.bookingRepository.create({
      bookingNumber: this.generateBookingNumber(),
      serviceId: createDto.serviceId,
      packageId: addons[0]?.id,
      addons: addons.length > 0 ? addons : null,
      clientId,
      providerId: service.providerId,
      eventDate,
      startTime: createDto.startTime,
      endTime: createDto.endTime,
      guestCount: createDto.guestCount,
      eventType: createDto.eventType ?? null,
      notes: createDto.notes,
      source: BookingSource.MARKETPLACE,
      status: BookingStatus.PENDING,
      subtotal,
      discount: 0,
      total,
    });

    await this.bookingRepository.save(booking);

    // Notify provider
    await this.notificationsService.create(
      service.provider.userId,
      NotificationType.BOOKING_CREATED,
      'New Booking Request',
      `You have a new booking request for ${service.name}`,
      { bookingId: booking.id },
    );

    return booking;
  }

  async createManual(
    providerId: string,
    createDto: CreateBookingDto & {
      clientName: string;
      clientEmail?: string;
      clientPhone?: string;
    },
  ): Promise<Booking> {
    // Get service details
    const service = await this.serviceRepository.findOne({
      where: { id: createDto.serviceId, providerId },
    });

    if (!service) {
      throw new NotFoundException('Service not found');
    }

    const eventDate = new Date(createDto.eventDate);

    const isAvailable = await this.availabilityService.checkAvailability(
      createDto.serviceId,
      eventDate,
      createDto.startTime,
      createDto.endTime,
    );

    if (!isAvailable) {
      throw new BadRequestException('Selected date/time is not available');
    }

    const addons = await this.resolveAddons(
      service.id,
      this.collectPackageIds(createDto),
    );
    const subtotal = this.sumPrice(
      this.servicePrice(service, createDto.startTime, createDto.endTime),
      addons,
    );
    // Providers may agree a different final price with walk-in clients.
    const total =
      createDto.total != null ? this.round(Number(createDto.total)) : subtotal;

    // Create booking (SaaS - internal)
    const booking = this.bookingRepository.create({
      bookingNumber: this.generateBookingNumber(),
      serviceId: createDto.serviceId,
      packageId: addons[0]?.id,
      addons: addons.length > 0 ? addons : null,
      clientId: createDto.clientId || null,
      providerId,
      eventDate,
      startTime: createDto.startTime,
      endTime: createDto.endTime,
      guestCount: createDto.guestCount,
      eventType: createDto.eventType ?? null,
      notes: createDto.notes,
      clientName: createDto.clientName,
      clientEmail: createDto.clientEmail,
      clientPhone: createDto.clientPhone,
      source: BookingSource.SAAS,
      status: BookingStatus.CONFIRMED,
      subtotal,
      discount: Math.max(0, this.round(subtotal - total)),
      total,
      depositAmount: createDto.depositAmount,
    });

    return this.bookingRepository.save(booking);
  }

  /** Confirmation email for a walk-in client who gave an email but has no account. */
  async emailWalkInConfirmation(bookingId: string): Promise<void> {
    const booking = await this.findById(bookingId);
    if (!booking.clientEmail || booking.clientId) return;

    const money = (n: number) =>
      `${new Intl.NumberFormat('fr-TN', { maximumFractionDigits: 3 }).format(n)} TND`;
    const paid = Number(booking.amountPaid ?? 0);
    const total = Number(booking.total);
    const when = new Date(booking.eventDate).toLocaleDateString('fr-TN', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });

    this.mailService.send({
      to: booking.clientEmail,
      subject: `Your booking with ${booking.provider.businessName} is confirmed`,
      name: booking.clientName,
      paragraphs: [
        `${booking.provider.businessName} confirmed your booking for ${booking.service.name} on ${when} (booking ${booking.bookingNumber}).`,
        paid > 0
          ? `Total: ${money(total)}. Paid so far: ${money(paid)}. Balance due: ${money(Math.max(0, total - paid))}.`
          : `Total: ${money(total)}.`,
        booking.provider.phone
          ? `Questions? Contact ${booking.provider.businessName} on ${booking.provider.phone}.`
          : `Questions? Reply to ${booking.provider.businessName} directly.`,
      ],
    });
  }

  /** Deletes a just-created manual booking (used to roll back a failed create). */
  async discardManualBooking(id: string, providerId: string): Promise<void> {
    await this.bookingRepository.delete({
      id,
      providerId,
      source: BookingSource.SAAS,
    });
  }

  async findById(id: string): Promise<Booking> {
    const booking = await this.bookingRepository.findOne({
      where: { id },
      relations: ['service', 'service.images', 'service.category', 'provider', 'provider.user', 'client', 'package'],
    });

    if (!booking) {
      throw new NotFoundException('Booking not found');
    }

    return booking;
  }

  async findByClient(
    clientId: string,
    page = 1,
    limit = 10,
    status?: BookingStatus,
  ): Promise<{ bookings: Booking[]; total: number }> {
    const query = this.bookingRepository.createQueryBuilder('booking')
      .leftJoinAndSelect('booking.service', 'service')
      .leftJoinAndSelect('service.images', 'images')
      .leftJoinAndSelect('booking.provider', 'provider')
      .leftJoinAndSelect('booking.review', 'review')
      .where('booking.clientId = :clientId', { clientId });

    if (status) {
      query.andWhere('booking.status = :status', { status });
    }

    const [bookings, total] = await query
      .skip((page - 1) * limit)
      .take(limit)
      .orderBy('booking.eventDate', 'DESC')
      .getManyAndCount();

    return { bookings, total };
  }

  async findByProvider(
    providerId: string,
    page = 1,
    limit = 10,
    status?: BookingStatus,
    startDate?: Date,
    endDate?: Date,
    search?: string,
  ): Promise<{ bookings: Booking[]; total: number }> {
    const query = this.bookingRepository.createQueryBuilder('booking')
      .leftJoinAndSelect('booking.service', 'service')
      .leftJoinAndSelect('booking.client', 'client')
      .where('booking.providerId = :providerId', { providerId });

    if (status) {
      query.andWhere('booking.status = :status', { status });
    }

    const term = search?.trim();
    if (term) {
      query.andWhere(
        `(booking.bookingNumber ILIKE :term
          OR booking.clientName ILIKE :term
          OR booking.clientEmail ILIKE :term
          OR booking.clientPhone ILIKE :term
          OR client.firstName ILIKE :term
          OR client.lastName ILIKE :term
          OR client.email ILIKE :term
          OR service.name ILIKE :term)`,
        { term: `%${term.replace(/[%_\\]/g, '\\$&')}%` },
      );
    }

    if (startDate && endDate) {
      query.andWhere('booking.eventDate BETWEEN :startDate AND :endDate', {
        startDate,
        endDate,
      });
    }

    const [bookings, total] = await query
      .skip((page - 1) * limit)
      .take(limit)
      .orderBy('booking.eventDate', 'DESC')
      .getManyAndCount();

    return { bookings, total };
  }

  async confirm(
    id: string,
    providerId: string,
  ): Promise<Booking & { declinedRequests?: number }> {
    const booking = await this.findById(id);

    if (booking.providerId !== providerId) {
      throw new ForbiddenException('You do not have access to this booking');
    }

    if (booking.status !== BookingStatus.PENDING) {
      throw new BadRequestException('Only pending bookings can be confirmed');
    }

    // Another request for the same date may have been confirmed (or the date
    // blocked) since this one was made: never confirm a double-booking.
    const stillAvailable = await this.availabilityService.checkAvailability(
      booking.serviceId,
      new Date(booking.eventDate),
      booking.startTime,
      booking.endTime,
    );
    if (!stillAvailable) {
      throw new BadRequestException(
        'This date is no longer available: it is already booked or blocked. Reject the request, or unblock the date first.',
      );
    }

    booking.status = BookingStatus.CONFIRMED;
    await this.bookingRepository.save(booking);

    // Notify client
    if (booking.clientId) {
      await this.notificationsService.create(
        booking.clientId,
        NotificationType.BOOKING_CONFIRMED,
        'Booking Confirmed',
        `Your booking for ${booking.service.name} has been confirmed`,
        { bookingId: booking.id },
      );
    }

    const declinedRequests = await this.declineRequestsThatNoLongerFit(booking);

    return Object.assign(booking, { declinedRequests });
  }

  /**
   * After a confirmation, other pending requests for the same day may no
   * longer fit (same service, or the provider's daily limit is reached).
   * Decline them now so those couples can look elsewhere right away.
   */
  private async declineRequestsThatNoLongerFit(confirmed: Booking): Promise<number> {
    const competing = await this.bookingRepository.find({
      where: {
        providerId: confirmed.providerId,
        eventDate: confirmed.eventDate,
        status: BookingStatus.PENDING,
      },
      relations: ['service'],
    });

    let declined = 0;
    for (const request of competing) {
      if (request.id === confirmed.id) continue;
      const stillFits = await this.availabilityService.checkAvailability(
        request.serviceId,
        new Date(request.eventDate),
        request.startTime,
        request.endTime,
      );
      if (stillFits) continue;

      request.status = BookingStatus.CANCELLED;
      request.cancelledBy = CancelledBy.PROVIDER;
      request.cancellationReason = 'The date is no longer available';
      request.cancelledAt = new Date();
      await this.bookingRepository.save(request);
      declined++;

      if (request.clientId) {
        await this.notificationsService.create(
          request.clientId,
          NotificationType.BOOKING_CANCELLED,
          'Date no longer available',
          `${request.service.name} is no longer available on ${new Date(request.eventDate).toLocaleDateString('fr-TN')}. Your request was declined.`,
          { bookingId: request.id },
        );
      }
    }
    return declined;
  }
  async reject(id: string, providerId: string, reason?: string): Promise<Booking> {
    const booking = await this.findById(id);

    if (booking.providerId !== providerId) {
      throw new ForbiddenException('You do not have access to this booking');
    }

    if (booking.status !== BookingStatus.PENDING) {
      throw new BadRequestException('Only pending bookings can be rejected');
    }

    booking.status = BookingStatus.CANCELLED;
    booking.cancelledBy = CancelledBy.PROVIDER;
    booking.cancellationReason = reason || 'Provider rejected the booking';
    booking.cancelledAt = new Date();
    await this.bookingRepository.save(booking);

    // Notify client
    if (booking.clientId) {
      await this.notificationsService.create(
        booking.clientId,
        NotificationType.BOOKING_CANCELLED,
        'Booking Cancelled',
        `Your booking for ${booking.service.name} was cancelled by the provider`,
        { bookingId: booking.id },
      );
    }

    return booking;
  }

  async cancel(
    id: string,
    userId: string,
    cancelledBy: CancelledBy,
    reason?: string,
  ): Promise<Booking> {
    const booking = await this.findById(id);

    // Verify access: userId is the client's user id, or the provider profile id
    if (cancelledBy === CancelledBy.CLIENT && booking.clientId !== userId) {
      throw new ForbiddenException('You do not have access to this booking');
    }
    if (cancelledBy === CancelledBy.PROVIDER && booking.providerId !== userId) {
      throw new ForbiddenException('You do not have access to this booking');
    }

    if (
      ![BookingStatus.PENDING, BookingStatus.CONFIRMED].includes(booking.status)
    ) {
      throw new BadRequestException('This booking cannot be cancelled');
    }

    booking.status = BookingStatus.CANCELLED;
    booking.cancelledBy = cancelledBy;
    booking.cancellationReason = reason || '';
    booking.cancelledAt = new Date();
    await this.bookingRepository.save(booking);

    // Tell the other party.
    const eventDay = new Date(booking.eventDate).toLocaleDateString('fr-TN');
    if (cancelledBy === CancelledBy.CLIENT && booking.provider?.userId) {
      await this.notificationsService.create(
        booking.provider.userId,
        NotificationType.BOOKING_CANCELLED,
        'Booking Cancelled',
        `The client cancelled their booking for ${booking.service.name} on ${eventDay}`,
        { bookingId: booking.id },
      );
    } else if (cancelledBy !== CancelledBy.CLIENT && booking.clientId) {
      await this.notificationsService.create(
        booking.clientId,
        NotificationType.BOOKING_CANCELLED,
        'Booking Cancelled',
        `Your booking for ${booking.service.name} on ${eventDay} was cancelled`,
        { bookingId: booking.id },
      );
    }

    return booking;
  }

  async complete(id: string, providerId: string): Promise<Booking> {
    const booking = await this.findById(id);

    if (booking.providerId !== providerId) {
      throw new ForbiddenException('You do not have access to this booking');
    }

    if (booking.status !== BookingStatus.CONFIRMED) {
      throw new BadRequestException('Only confirmed bookings can be completed');
    }

    booking.status = BookingStatus.COMPLETED;
    await this.bookingRepository.save(booking);

    // Update provider stats
    await this.providerRepository.increment(
      { id: providerId },
      'totalBookings',
      1,
    );

    await this.providerRepository.increment(
      { id: providerId },
      'totalRevenue',
      Number(booking.total),
    );

    // Notify client
    if (booking.clientId) {
      await this.notificationsService.create(
        booking.clientId,
        NotificationType.BOOKING_COMPLETED,
        'Booking Completed',
        `Your booking for ${booking.service.name} has been completed. Please leave a review!`,
        { bookingId: booking.id },
      );
    }

    return booking;
  }

  async markNoShow(id: string, providerId: string): Promise<Booking> {
    const booking = await this.findById(id);

    if (booking.providerId !== providerId) {
      throw new ForbiddenException('You do not have access to this booking');
    }

    if (
      ![BookingStatus.CONFIRMED, BookingStatus.IN_PROGRESS].includes(
        booking.status,
      )
    ) {
      throw new BadRequestException(
        'Only confirmed bookings can be marked as no-show',
      );
    }

    booking.status = BookingStatus.NO_SHOW;
    return this.bookingRepository.save(booking);
  }

  async getCalendarEvents(
    providerId: string,
    startDate: Date,
    endDate: Date,
  ): Promise<Booking[]> {
    return this.bookingRepository.find({
      where: {
        providerId,
        eventDate: Between(startDate, endDate),
        // Pending requests show too, so providers see demand for a date.
        status: In([BookingStatus.CONFIRMED, BookingStatus.PENDING]),
      },
      relations: ['service', 'client'],
      order: { eventDate: 'ASC', startTime: 'ASC' },
    });
  }

  /**
   * The provider's clients, built from their bookings: registered clients by
   * account, walk-ins by email, phone or name. With totals and last event.
   */
  async getProviderClients(providerId: string, search?: string) {
    const key = `COALESCE(
      booking.client_id::text,
      NULLIF(LOWER(TRIM(booking.client_email)), ''),
      NULLIF(REGEXP_REPLACE(COALESCE(booking.client_phone, ''), '[^0-9]', '', 'g'), ''),
      LOWER(TRIM(booking.client_name))
    )`;
    const name = `COALESCE(NULLIF(TRIM(CONCAT(client.first_name, ' ', client.last_name)), ''), booking.client_name)`;
    const query = this.bookingRepository
      .createQueryBuilder('booking')
      .leftJoin('booking.client', 'client')
      .select(key, 'key')
      .addSelect(`MAX(${name})`, 'name')
      .addSelect('MAX(COALESCE(client.email, booking.client_email))', 'email')
      .addSelect('MAX(COALESCE(client.phone, booking.client_phone))', 'phone')
      .addSelect('BOOL_OR(booking.client_id IS NOT NULL)', 'hasAccount')
      .addSelect('COUNT(*)', 'bookings')
      .addSelect(
        `COALESCE(SUM(booking.amount_paid) FILTER (WHERE booking.status <> 'cancelled'), 0)`,
        'totalPaid',
      )
      .addSelect(
        `COALESCE(SUM(booking.total - booking.amount_paid) FILTER (WHERE booking.status IN ('confirmed', 'in_progress', 'completed')), 0)`,
        'balanceDue',
      )
      .addSelect("TO_CHAR(MAX(booking.event_date), 'YYYY-MM-DD')", 'lastEventDate')
      .addSelect(
        `TO_CHAR(MIN(booking.event_date) FILTER (WHERE booking.status = 'confirmed' AND booking.event_date >= CURRENT_DATE), 'YYYY-MM-DD')`,
        'nextEventDate',
      )
      .where('booking.provider_id = :providerId', { providerId })
      .andWhere(`${key} IS NOT NULL`)
      .groupBy(key)
      .orderBy('MAX(booking.created_at)', 'DESC');

    const term = search?.trim();
    if (term) {
      query.having(
        `MAX(${name}) ILIKE :term OR MAX(COALESCE(client.email, booking.client_email)) ILIKE :term OR MAX(COALESCE(client.phone, booking.client_phone)) ILIKE :term`,
        { term: `%${term.replace(/[%_\\]/g, '\\$&')}%` },
      );
    }

    const rows = await query.limit(200).getRawMany<{
      key: string;
      name: string | null;
      email: string | null;
      phone: string | null;
      hasAccount: boolean;
      bookings: string;
      totalPaid: string;
      balanceDue: string;
      lastEventDate: string | null;
      nextEventDate: string | null;
    }>();

    return rows.map((row) => ({
      ...row,
      bookings: Number(row.bookings),
      totalPaid: this.round(Number(row.totalPaid)),
      balanceDue: this.round(Number(row.balanceDue)),
    }));
  }

  /**
   * What needs the provider's attention now: requests to answer, money to
   * collect before upcoming events, this week's events, past events to close.
   */
  async getProviderInbox(providerId: string) {
    const pad = (n: number) => String(n).padStart(2, '0');
    const dayKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    const now = new Date();
    const today = dayKey(now);
    const inDays = (n: number) => {
      const d = new Date(now);
      d.setDate(d.getDate() + n);
      return dayKey(d);
    };

    const base = () =>
      this.bookingRepository
        .createQueryBuilder('booking')
        .leftJoinAndSelect('booking.service', 'service')
        .leftJoinAndSelect('booking.client', 'client')
        .where('booking.providerId = :providerId', { providerId });

    const [pendingRequests, pendingCount, balancesDue, thisWeek, toComplete] = await Promise.all([
      base()
        .andWhere('booking.status = :status', { status: BookingStatus.PENDING })
        .orderBy('booking.createdAt', 'ASC')
        .take(5)
        .getMany(),
      this.bookingRepository.count({ where: { providerId, status: BookingStatus.PENDING } }),
      base()
        .andWhere('booking.status = :status', { status: BookingStatus.CONFIRMED })
        .andWhere('booking.eventDate BETWEEN :from AND :to', { from: today, to: inDays(30) })
        .andWhere('booking.total > booking.amountPaid')
        .orderBy('booking.eventDate', 'ASC')
        .take(5)
        .getMany(),
      base()
        .andWhere('booking.status = :status', { status: BookingStatus.CONFIRMED })
        .andWhere('booking.eventDate BETWEEN :from AND :to', { from: today, to: inDays(6) })
        .orderBy('booking.eventDate', 'ASC')
        .addOrderBy('booking.startTime', 'ASC')
        .getMany(),
      base()
        .andWhere('booking.status = :status', { status: BookingStatus.CONFIRMED })
        .andWhere('booking.eventDate < :today', { today })
        .orderBy('booking.eventDate', 'ASC')
        .take(5)
        .getMany(),
    ]);

    return {
      pendingRequests: { count: pendingCount, items: pendingRequests },
      balancesDue,
      thisWeek,
      toComplete,
    };
  }

  async getClientStats(clientId: string): Promise<{
    upcomingBookings: number;
    pendingBookings: number;
    completedBookings: number;
    totalBookings: number;
  }> {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const base = () =>
      this.bookingRepository
        .createQueryBuilder('booking')
        .where('booking.clientId = :clientId', { clientId });

    const [upcomingBookings, pendingBookings, completedBookings, totalBookings] =
      await Promise.all([
        base()
          .andWhere('booking.status = :status', { status: BookingStatus.CONFIRMED })
          .andWhere('booking.eventDate >= :today', { today })
          .getCount(),
        base()
          .andWhere('booking.status = :status', { status: BookingStatus.PENDING })
          .getCount(),
        base()
          .andWhere('booking.status = :status', { status: BookingStatus.COMPLETED })
          .getCount(),
        base().getCount(),
      ]);

    return { upcomingBookings, pendingBookings, completedBookings, totalBookings };
  }

  async getProviderStats(providerId: string): Promise<{
    totalBookings: number;
    pendingBookings: number;
    confirmedBookings: number;
    completedBookings: number;
    cancelledBookings: number;
    noShowBookings: number;
    todayBookings: number;
    upcomingBookings: number;
    activeServices: number;
    monthlyBookings: { month: string; count: number }[];
    collectedThisMonth: number;
    outstandingBalance: number;
  }> {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);

    const countsByStatus = await this.bookingRepository
      .createQueryBuilder('booking')
      .select('booking.status', 'status')
      .addSelect('COUNT(*)', 'count')
      .where('booking.providerId = :providerId', { providerId })
      .groupBy('booking.status')
      .getRawMany<{ status: BookingStatus; count: string }>();

    const byStatus = (status: BookingStatus) =>
      Number(countsByStatus.find((row) => row.status === status)?.count ?? 0);
    const totalBookings = countsByStatus.reduce(
      (sum, row) => sum + Number(row.count),
      0,
    );

    // Requests received per month over the last 6 months (including empty months)
    const sixMonthsAgo = new Date(today.getFullYear(), today.getMonth() - 5, 1);
    const monthlyRows = await this.bookingRepository
      .createQueryBuilder('booking')
      .select("TO_CHAR(booking.createdAt, 'YYYY-MM')", 'month')
      .addSelect('COUNT(*)', 'count')
      .where('booking.providerId = :providerId', { providerId })
      .andWhere('booking.createdAt >= :since', { since: sixMonthsAgo })
      .groupBy('month')
      .getRawMany<{ month: string; count: string }>();

    const monthlyBookings: { month: string; count: number }[] = [];
    for (let i = 0; i < 6; i++) {
      const d = new Date(sixMonthsAgo.getFullYear(), sixMonthsAgo.getMonth() + i, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      monthlyBookings.push({
        month: d.toLocaleDateString('en-US', { month: 'short', year: '2-digit' }),
        count: Number(monthlyRows.find((row) => row.month === key)?.count ?? 0),
      });
    }

    const monthStart = new Date(today.getFullYear(), today.getMonth(), 1);
    const nextMonthStart = new Date(today.getFullYear(), today.getMonth() + 1, 1);

    const [todayBookings, upcomingBookings, activeServices, collectedRow, outstandingRow] = await Promise.all([
      this.bookingRepository.count({
        where: {
          providerId,
          eventDate: Between(today, tomorrow),
          status: BookingStatus.CONFIRMED,
        },
      }),
      this.bookingRepository
        .createQueryBuilder('booking')
        .where('booking.providerId = :providerId', { providerId })
        .andWhere('booking.status = :status', { status: BookingStatus.CONFIRMED })
        .andWhere('booking.eventDate >= :today', { today })
        .getCount(),
      this.serviceRepository.count({ where: { providerId, isActive: true } }),
      // Money received this month (online or recorded offline), net of refunds
      this.bookingRepository.manager
        .getRepository(Payment)
        .createQueryBuilder('payment')
        .innerJoin('payment.booking', 'booking')
        .select('COALESCE(SUM(payment.amount - COALESCE(payment.refundAmount, 0)), 0)', 'total')
        .where('booking.providerId = :providerId', { providerId })
        .andWhere('payment.status IN (:...statuses)', {
          statuses: [PaymentStatus.SUCCEEDED, PaymentStatus.PARTIALLY_REFUNDED],
        })
        .andWhere('COALESCE(payment.paidAt, CAST(payment.createdAt AS date)) >= :monthStart', { monthStart })
        .andWhere('COALESCE(payment.paidAt, CAST(payment.createdAt AS date)) < :nextMonthStart', { nextMonthStart })
        .getRawOne<{ total: string }>(),
      // Still to collect on bookings that are going ahead or have happened
      this.bookingRepository
        .createQueryBuilder('booking')
        .select('COALESCE(SUM(booking.total - booking.amountPaid), 0)', 'total')
        .where('booking.providerId = :providerId', { providerId })
        .andWhere('booking.status IN (:...statuses)', {
          statuses: [BookingStatus.CONFIRMED, BookingStatus.IN_PROGRESS, BookingStatus.COMPLETED],
        })
        .andWhere('booking.total > booking.amountPaid')
        .getRawOne<{ total: string }>(),
    ]);

    return {
      totalBookings,
      pendingBookings: byStatus(BookingStatus.PENDING),
      confirmedBookings: byStatus(BookingStatus.CONFIRMED),
      completedBookings: byStatus(BookingStatus.COMPLETED),
      cancelledBookings: byStatus(BookingStatus.CANCELLED),
      noShowBookings: byStatus(BookingStatus.NO_SHOW),
      todayBookings,
      upcomingBookings,
      activeServices,
      monthlyBookings,
      collectedThisMonth: this.round(Number(collectedRow?.total) || 0),
      outstandingBalance: this.round(Number(outstandingRow?.total) || 0),
    };
  }
}
