import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { Availability } from '../../database/entities/availability.entity';
import { BlockedDate } from '../../database/entities/blocked-date.entity';
import { Booking, BookingStatus } from '../../database/entities/booking.entity';
import { Service } from '../../database/entities/service.entity';

/** A `date` column comes back from Postgres as 'YYYY-MM-DD'; tolerate Date too. */
function toDateKey(value: Date | string): string {
  if (typeof value === 'string') return value.slice(0, 10);
  // new Date('YYYY-MM-DD') is UTC midnight: its UTC fields are the calendar date.
  if (
    value.getUTCHours() === 0 &&
    value.getUTCMinutes() === 0 &&
    value.getUTCSeconds() === 0 &&
    value.getUTCMilliseconds() === 0
  ) {
    return value.toISOString().slice(0, 10);
  }
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`;
}

@Injectable()
export class AvailabilityService {
  constructor(
    @InjectRepository(Availability)
    private readonly availabilityRepository: Repository<Availability>,
    @InjectRepository(BlockedDate)
    private readonly blockedDateRepository: Repository<BlockedDate>,
    @InjectRepository(Booking)
    private readonly bookingRepository: Repository<Booking>,
    @InjectRepository(Service)
    private readonly serviceRepository: Repository<Service>,
  ) {}

  async getWeeklySchedule(serviceId: string): Promise<Availability[]> {
    return this.availabilityRepository.find({
      where: { serviceId },
      order: { dayOfWeek: 'ASC' },
    });
  }

  /** Throws 404 unless the service belongs to the provider. */
  async assertServiceOwner(serviceId: string, providerId: string): Promise<Service> {
    const service = await this.serviceRepository.findOne({ where: { id: serviceId } });
    if (!service || service.providerId !== providerId) {
      throw new NotFoundException('Service not found');
    }
    return service;
  }

  /** Rejects duplicate days and end times before start times. */
  private validateSchedule(schedule: { dayOfWeek: number; startTime: string; endTime: string }[]): void {
    const days = new Set<number>();
    for (const slot of schedule) {
      if (days.has(slot.dayOfWeek)) {
        throw new BadRequestException('Each day can appear only once in the schedule');
      }
      days.add(slot.dayOfWeek);
      if (slot.endTime <= slot.startTime) {
        throw new BadRequestException('End time must be after start time');
      }
    }
  }

  /** Weekly schedule of each of the provider's services. */
  async getProviderSchedules(providerId: string) {
    const services = await this.serviceRepository.find({
      where: { providerId },
      select: ['id', 'name'],
      order: { createdAt: 'ASC' },
    });
    if (services.length === 0) return [];
    const schedules = await this.availabilityRepository.find({
      where: { serviceId: In(services.map((s) => s.id)) },
      order: { dayOfWeek: 'ASC' },
    });
    return services.map((service) => ({
      serviceId: service.id,
      name: service.name,
      schedule: schedules
        .filter((slot) => slot.serviceId === service.id)
        .map(({ dayOfWeek, startTime, endTime, isAvailable }) => ({
          dayOfWeek,
          startTime: String(startTime).slice(0, 5),
          endTime: String(endTime).slice(0, 5),
          isAvailable,
        })),
    }));
  }

  /** Applies one weekly schedule to several (default: all) of the provider's services. */
  async setProviderSchedule(
    providerId: string,
    schedule: { dayOfWeek: number; startTime: string; endTime: string; isAvailable: boolean }[],
    serviceIds?: string[],
  ): Promise<number> {
    this.validateSchedule(schedule);
    const owned = await this.serviceRepository.find({ where: { providerId }, select: ['id'] });
    const ownedIds = new Set(owned.map((s) => s.id));
    const targets = serviceIds?.length ? serviceIds : [...ownedIds];
    if (targets.some((id) => !ownedIds.has(id))) {
      throw new NotFoundException('Service not found');
    }
    for (const serviceId of targets) {
      await this.setWeeklySchedule(serviceId, schedule);
    }
    return targets.length;
  }

  /**
   * Everything the provider calendar shows for a period in one call:
   * confirmed and pending bookings, and blocked dates of all services.
   */
  async getProviderCalendar(providerId: string, start: string, end: string) {
    const from = start.slice(0, 10);
    const to = end.slice(0, 10);
    const [bookings, blockedDates] = await Promise.all([
      this.bookingRepository
        .createQueryBuilder('booking')
        .leftJoinAndSelect('booking.service', 'service')
        .leftJoinAndSelect('booking.client', 'client')
        .where('booking.providerId = :providerId', { providerId })
        .andWhere('booking.status IN (:...statuses)', {
          statuses: [BookingStatus.CONFIRMED, BookingStatus.PENDING],
        })
        .andWhere('booking.eventDate BETWEEN :from AND :to', { from, to })
        .orderBy('booking.eventDate', 'ASC')
        .addOrderBy('booking.startTime', 'ASC')
        .getMany(),
      this.blockedDateRepository
        .createQueryBuilder('blocked')
        .innerJoin('blocked.service', 'service')
        .addSelect(['service.id', 'service.name'])
        .where('service.providerId = :providerId', { providerId })
        .andWhere('blocked.date BETWEEN :from AND :to', { from, to })
        .orderBy('blocked.date', 'ASC')
        .getMany(),
    ]);
    return { bookings, blockedDates };
  }

  async setWeeklySchedule(
    serviceId: string,
    schedule: {
      dayOfWeek: number;
      startTime: string;
      endTime: string;
      isAvailable: boolean;
    }[],
  ): Promise<Availability[]> {
    // Verify service exists
    const service = await this.serviceRepository.findOne({
      where: { id: serviceId },
    });

    if (!service) {
      throw new NotFoundException('Service not found');
    }

    // Delete existing schedule
    await this.availabilityRepository.delete({ serviceId });

    // Create new schedule
    const availability = schedule.map((slot) =>
      this.availabilityRepository.create({
        serviceId,
        ...slot,
      }),
    );

    return this.availabilityRepository.save(availability);
  }

  async getBlockedDates(
    serviceId: string,
    startDate?: Date,
    endDate?: Date,
  ): Promise<BlockedDate[]> {
    const query = this.blockedDateRepository.createQueryBuilder('blocked')
      .where('blocked.serviceId = :serviceId', { serviceId });

    if (startDate && endDate) {
      query.andWhere('blocked.date BETWEEN :startDate AND :endDate', {
        startDate,
        endDate,
      });
    }

    return query.orderBy('blocked.date', 'ASC').getMany();
  }

  async blockDate(
    serviceId: string,
    date: Date,
    reason?: string,
  ): Promise<BlockedDate> {
    const blockedDate = this.blockedDateRepository.create({
      serviceId,
      date,
      reason,
    });

    return this.blockedDateRepository.save(blockedDate);
  }

  async blockDates(
    serviceId: string,
    dates: { date: Date; reason?: string }[],
  ): Promise<BlockedDate[]> {
    const blockedDates = dates.map((d) =>
      this.blockedDateRepository.create({
        serviceId,
        date: d.date,
        reason: d.reason,
      }),
    );

    return this.blockedDateRepository.save(blockedDates);
  }

  async unblockDate(serviceId: string, blockedDateId: string): Promise<void> {
    await this.blockedDateRepository.delete({
      id: blockedDateId,
      serviceId,
    });
  }

  async checkAvailability(
    serviceId: string,
    date: Date,
    startTime?: string,
    endTime?: string,
  ): Promise<boolean> {
    // Check if date is blocked
    const blockedDate = await this.blockedDateRepository.findOne({
      where: { serviceId, date },
    });

    if (blockedDate) {
      return false;
    }

    // Check weekly schedule. If the provider hasn't configured ANY schedule
    // for this service yet, treat every day as available (so services are
    // bookable out of the box); once a schedule exists, honor it strictly.
    const dayOfWeek = new Date(date).getDay();
    const scheduleCount = await this.availabilityRepository.count({
      where: { serviceId },
    });

    if (scheduleCount > 0) {
      const schedule = await this.availabilityRepository.findOne({
        where: { serviceId, dayOfWeek },
      });

      if (!schedule || !schedule.isAvailable) {
        return false;
      }
    }

    // Provider-wide daily limit (across all of the provider's services)
    if (!(await this.providerHasCapacity(serviceId, date))) {
      return false;
    }

    // Check for existing bookings
    const existingBooking = await this.bookingRepository.findOne({
      where: {
        serviceId,
        eventDate: date,
        status: BookingStatus.CONFIRMED,
      },
    });

    if (existingBooking) {
      // If times overlap, not available
      if (startTime && endTime && existingBooking.startTime && existingBooking.endTime) {
        const newStart = this.timeToMinutes(startTime);
        const newEnd = this.timeToMinutes(endTime);
        const existingStart = this.timeToMinutes(existingBooking.startTime);
        const existingEnd = this.timeToMinutes(existingBooking.endTime);

        if (newStart < existingEnd && newEnd > existingStart) {
          return false;
        }
      } else {
        // If no times specified, date is booked
        return false;
      }
    }

    return true;
  }

  /** The provider of a service and its daily event limit (null = none). */
  private async getProviderLimit(
    serviceId: string,
  ): Promise<{ providerId: string; maxEventsPerDay: number | null } | null> {
    const service = await this.serviceRepository.findOne({
      where: { id: serviceId },
      relations: ['provider'],
    });
    if (!service) return null;
    return {
      providerId: service.providerId,
      maxEventsPerDay: service.provider?.maxEventsPerDay ?? null,
    };
  }

  /** False when the provider already has their maximum confirmed events that day. */
  private async providerHasCapacity(serviceId: string, date: Date | string): Promise<boolean> {
    const limit = await this.getProviderLimit(serviceId);
    if (!limit?.maxEventsPerDay) return true;

    const confirmedThatDay = await this.bookingRepository
      .createQueryBuilder('booking')
      .where('booking.providerId = :providerId', { providerId: limit.providerId })
      .andWhere('booking.status = :status', { status: BookingStatus.CONFIRMED })
      .andWhere('booking.eventDate = :day', { day: toDateKey(date) })
      .getCount();

    return confirmedThatDay < limit.maxEventsPerDay;
  }

  async getAvailableDates(
    serviceId: string,
    month: number,
    year: number,
  ): Promise<{ date: string; available: boolean }[]> {
    // Work with calendar-date strings (YYYY-MM-DD) throughout: converting
    // local Date objects with toISOString() shifts days east of UTC.
    const pad = (n: number) => String(n).padStart(2, '0');
    const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const first = `${year}-${pad(month)}-01`;
    const last = `${year}-${pad(month)}-${pad(daysInMonth)}`;

    const [blockedDates, bookings, schedule] = await Promise.all([
      this.blockedDateRepository
        .createQueryBuilder('blocked')
        .where('blocked.serviceId = :serviceId', { serviceId })
        .andWhere('blocked.date BETWEEN :first AND :last', { first, last })
        .getMany(),
      this.bookingRepository
        .createQueryBuilder('booking')
        .where('booking.serviceId = :serviceId', { serviceId })
        .andWhere('booking.status = :status', { status: BookingStatus.CONFIRMED })
        .andWhere('booking.eventDate BETWEEN :first AND :last', { first, last })
        .getMany(),
      this.availabilityRepository.find({ where: { serviceId } }),
    ]);

    const blockedSet = new Set(blockedDates.map((b) => toDateKey(b.date)));
    const bookedSet = new Set(bookings.map((b) => toDateKey(b.eventDate)));

    // Days where the provider is already at their daily limit across services
    const limit = await this.getProviderLimit(serviceId);
    if (limit?.maxEventsPerDay) {
      const perDay = await this.bookingRepository
        .createQueryBuilder('booking')
        .select("TO_CHAR(booking.eventDate, 'YYYY-MM-DD')", 'day')
        .addSelect('COUNT(*)', 'count')
        .where('booking.providerId = :providerId', { providerId: limit.providerId })
        .andWhere('booking.status = :status', { status: BookingStatus.CONFIRMED })
        .andWhere('booking.eventDate BETWEEN :first AND :last', { first, last })
        .groupBy('day')
        .getRawMany<{ day: string; count: string }>();
      perDay
        .filter((row) => Number(row.count) >= limit.maxEventsPerDay!)
        .forEach((row) => bookedSet.add(row.day));
    }

    // Same rule as checkAvailability(): with no weekly schedule configured,
    // every day is open.
    const hasSchedule = schedule.length > 0;
    const availableDays = new Set(
      schedule.filter((s) => s.isAvailable).map((s) => s.dayOfWeek),
    );

    const now = new Date();
    const todayKey = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;

    const dates: { date: string; available: boolean }[] = [];
    for (let day = 1; day <= daysInMonth; day++) {
      const date = `${year}-${pad(month)}-${pad(day)}`;
      const dayOfWeek = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
      const available =
        date >= todayKey &&
        (!hasSchedule || availableDays.has(dayOfWeek)) &&
        !blockedSet.has(date) &&
        !bookedSet.has(date);
      dates.push({ date, available });
    }

    return dates;
  }

  async getAvailableTimeSlots(
    serviceId: string,
    date: Date,
  ): Promise<{ start: string; end: string }[]> {
    const dayOfWeek = new Date(date).getDay();

    const schedule = await this.availabilityRepository.findOne({
      where: { serviceId, dayOfWeek },
    });

    if (!schedule || !schedule.isAvailable) {
      return [];
    }

    // Get existing bookings for the date
    const bookings = await this.bookingRepository.find({
      where: {
        serviceId,
        eventDate: date,
        status: BookingStatus.CONFIRMED,
      },
    });

    // For simplicity, return the full schedule time if no bookings
    // In a real app, you'd calculate available time slots based on service duration
    if (bookings.length === 0) {
      return [{ start: schedule.startTime, end: schedule.endTime }];
    }

    // Return empty if fully booked
    return [];
  }

  private timeToMinutes(time: string): number {
    const [hours, minutes] = time.split(':').map(Number);
    return hours * 60 + minutes;
  }
}
