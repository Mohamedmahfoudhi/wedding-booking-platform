import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, Between } from 'typeorm';
import { User, UserRole } from '../../database/entities/user.entity';
import { ProviderProfile } from '../../database/entities/provider-profile.entity';
import { Service, ServiceStatus } from '../../database/entities/service.entity';
import { Booking, BookingStatus } from '../../database/entities/booking.entity';
import { Payment, PaymentStatus } from '../../database/entities/payment.entity';
import { Review } from '../../database/entities/review.entity';
import { Category } from '../../database/entities/category.entity';
import { InvoiceStatus, VendorInvoice } from '../../database/entities/vendor-invoice.entity';
import { AdminAuditLog } from '../../database/entities/admin-audit-log.entity';
import { NotificationType } from '../../database/entities/notification.entity';
import { NotificationsService } from '../notifications/notifications.service';
import { recalculateRatings } from '../reviews/rating-aggregates';

@Injectable()
export class AdminService {
  constructor(
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
    @InjectRepository(ProviderProfile)
    private readonly providerRepository: Repository<ProviderProfile>,
    @InjectRepository(Service)
    private readonly serviceRepository: Repository<Service>,
    @InjectRepository(Booking)
    private readonly bookingRepository: Repository<Booking>,
    @InjectRepository(Payment)
    private readonly paymentRepository: Repository<Payment>,
    @InjectRepository(Review)
    private readonly reviewRepository: Repository<Review>,
    @InjectRepository(Category)
    private readonly categoryRepository: Repository<Category>,
    private readonly notificationsService: NotificationsService,
    @InjectRepository(VendorInvoice)
    private readonly invoiceRepository: Repository<VendorInvoice>,
    @InjectRepository(AdminAuditLog)
    private readonly auditRepository: Repository<AdminAuditLog>,
  ) {}

  async getDashboardStats(): Promise<{
    totalUsers: number;
    totalProviders: number;
    totalServices: number;
    totalBookings: number;
    pendingServices: number;
    pendingProviders: number;
    totalRevenue: number;
    monthlyRevenue: number;
    pendingInvoices: number;
    lowRatingReviews: number;
  }> {
    const now = new Date();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const endOfMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0);

    const [
      totalUsers,
      totalProviders,
      totalServices,
      totalBookings,
      pendingServices,
      pendingProviders,
      totalRevenueResult,
      monthlyRevenueResult,
    ] = await Promise.all([
      this.userRepository.count(),
      this.providerRepository.count(),
      this.serviceRepository.count({ where: { status: ServiceStatus.APPROVED } }),
      this.bookingRepository.count(),
      this.serviceRepository.count({ where: { status: ServiceStatus.PENDING } }),
      // Unverified providers that have at least one service (the ones worth checking)
      this.providerRepository
        .createQueryBuilder('provider')
        .where('provider.isVerified = false')
        .andWhere('EXISTS (SELECT 1 FROM services s WHERE s.provider_id = provider.id)')
        .getCount(),
      this.paymentRepository
        .createQueryBuilder('payment')
        .select('SUM(payment.amount)', 'total')
        .where('payment.status = :status', { status: PaymentStatus.SUCCEEDED })
        .getRawOne(),
      this.paymentRepository
        .createQueryBuilder('payment')
        .select('SUM(payment.amount)', 'total')
        .where('payment.status = :status', { status: PaymentStatus.SUCCEEDED })
        .andWhere('payment.createdAt BETWEEN :start AND :end', {
          start: startOfMonth,
          end: endOfMonth,
        })
        .getRawOne(),
    ]);

    const thirtyDaysAgo = new Date(now.getTime() - 30 * 86_400_000);
    const [pendingInvoices, lowRatingReviews] = await Promise.all([
      this.invoiceRepository.count({ where: { status: InvoiceStatus.PENDING } }),
      this.reviewRepository
        .createQueryBuilder('review')
        .where('review.rating <= 2')
        .andWhere('review.isVisible = true')
        .andWhere('review.createdAt >= :since', { since: thirtyDaysAgo })
        .getCount(),
    ]);

    return {
      pendingInvoices,
      lowRatingReviews,
      totalUsers,
      totalProviders,
      totalServices,
      totalBookings,
      pendingServices,
      pendingProviders,
      totalRevenue: Number(totalRevenueResult?.total) || 0,
      monthlyRevenue: Number(monthlyRevenueResult?.total) || 0,
    };
  }

  async getRevenueChart(months = 12): Promise<{ month: string; revenue: number }[]> {
    const results: { month: string; revenue: number }[] = [];
    const now = new Date();

    for (let i = months - 1; i >= 0; i--) {
      const startDate = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const endDate = new Date(now.getFullYear(), now.getMonth() - i + 1, 0);

      const result = await this.paymentRepository
        .createQueryBuilder('payment')
        .select('SUM(payment.amount)', 'total')
        .where('payment.status = :status', { status: PaymentStatus.SUCCEEDED })
        .andWhere('payment.createdAt BETWEEN :start AND :end', {
          start: startDate,
          end: endDate,
        })
        .getRawOne();

      results.push({
        month: startDate.toLocaleDateString('en-US', { month: 'short', year: '2-digit' }),
        revenue: Number(result?.total) || 0,
      });
    }

    return results;
  }

  async getAuditLog(page: number, limit: number, targetId?: string) {
    const [entries, total] = await this.auditRepository.findAndCount({
      where: targetId ? { targetId } : {},
      order: { createdAt: 'DESC' },
      skip: (page - 1) * limit,
      take: limit,
    });
    return { entries, total };
  }

  // Users management
  async getUsers(
    page = 1,
    limit = 10,
    role?: UserRole,
    search?: string,
  ): Promise<{ users: User[]; total: number }> {
    const query = this.userRepository.createQueryBuilder('user');

    if (role) {
      query.where('user.role = :role', { role });
    }

    if (search) {
      query.andWhere(
        '(user.email ILIKE :search OR user.firstName ILIKE :search OR user.lastName ILIKE :search)',
        { search: `%${search}%` },
      );
    }

    const [users, total] = await query
      .skip((page - 1) * limit)
      .take(limit)
      .orderBy('user.createdAt', 'DESC')
      .getManyAndCount();

    return { users, total };
  }

  async updateUser(id: string, data: Partial<User>): Promise<User> {
    const user = await this.userRepository.findOne({ where: { id } });
    if (!user) {
      throw new NotFoundException('User not found');
    }

    Object.assign(user, data);
    return this.userRepository.save(user);
  }

  async deleteUser(id: string): Promise<void> {
    await this.userRepository.delete(id);
  }

  // Providers management
  async getProviders(
    page = 1,
    limit = 10,
    verified?: boolean,
    search?: string,
  ): Promise<{ providers: ProviderProfile[]; total: number }> {
    const query = this.providerRepository.createQueryBuilder('provider')
      .leftJoinAndSelect('provider.user', 'user');

    if (verified !== undefined) {
      query.where('provider.isVerified = :verified', { verified });
    }

    if (search) {
      query.andWhere(
        '(provider.businessName ILIKE :search OR user.email ILIKE :search)',
        { search: `%${search}%` },
      );
    }

    const [providers, total] = await query
      .skip((page - 1) * limit)
      .take(limit)
      .orderBy('provider.createdAt', 'DESC')
      .getManyAndCount();

    return { providers, total };
  }

  async verifyProvider(
    id: string,
    verified: boolean,
    checklist?: Record<string, boolean>,
    note?: string,
  ): Promise<ProviderProfile> {
    const provider = await this.providerRepository.findOne({ where: { id } });
    if (!provider) {
      throw new NotFoundException('Provider not found');
    }

    // The Verified badge means these four things were checked.
    const REQUIRED = ['identity', 'businessRegistration', 'portfolio', 'phone'];
    if (verified && !REQUIRED.every((key) => checklist?.[key] === true)) {
      throw new BadRequestException(
        'Check identity, business registration, portfolio and phone before verifying',
      );
    }
    if (checklist) provider.verificationChecklist = checklist;
    if (note !== undefined) provider.verificationNote = note.trim() || null;

    const wasVerified = provider.isVerified;
    provider.isVerified = verified;
    const saved = await this.providerRepository.save(provider);

    if (verified && !wasVerified) {
      await this.notificationsService.create(
        provider.userId,
        NotificationType.PROVIDER_VERIFIED,
        'Profile Verified',
        'Your business is verified: the Verified badge now shows on your profile and services',
        { providerId: provider.id },
      );
    }

    return saved;
  }

  async featureProvider(id: string, featured: boolean): Promise<ProviderProfile> {
    const provider = await this.providerRepository.findOne({ where: { id } });
    if (!provider) {
      throw new NotFoundException('Provider not found');
    }

    provider.isFeatured = featured;
    return this.providerRepository.save(provider);
  }

  // Services management
  async getServices(
    page = 1,
    limit = 10,
    status?: ServiceStatus,
    categoryId?: string,
    categorySlug?: string,
  ): Promise<{ services: Service[]; total: number }> {
    const query = this.serviceRepository.createQueryBuilder('service')
      .leftJoinAndSelect('service.provider', 'provider')
      .leftJoinAndSelect('provider.user', 'user')
      .leftJoinAndSelect('service.category', 'category')
      .leftJoinAndSelect('service.images', 'images')
      .leftJoinAndSelect('service.packages', 'packages');

    if (status) {
      query.andWhere('service.status = :status', { status });
    }

    if (categoryId) {
      query.andWhere('service.categoryId = :categoryId', { categoryId });
    }

    if (categorySlug) {
      query.andWhere('category.slug = :categorySlug', { categorySlug });
    }

    const [services, total] = await query
      .skip((page - 1) * limit)
      .take(limit)
      .orderBy('service.createdAt', 'DESC')
      .getManyAndCount();

    return { services, total };
  }

  async approveService(id: string): Promise<Service> {
    const service = await this.serviceRepository.findOne({
      where: { id },
      relations: ['provider'],
    });
    if (!service) {
      throw new NotFoundException('Service not found');
    }

    service.status = ServiceStatus.APPROVED;
    service.rejectionReason = '';
    const saved = await this.serviceRepository.save(service);

    await this.notificationsService.create(
      service.provider.userId,
      NotificationType.SERVICE_APPROVED,
      'Service Approved',
      `"${service.name}" is approved and now visible on the marketplace`,
      { serviceId: service.id },
    );

    return saved;
  }

  async rejectService(id: string, reason: string): Promise<Service> {
    const service = await this.serviceRepository.findOne({
      where: { id },
      relations: ['provider'],
    });
    if (!service) {
      throw new NotFoundException('Service not found');
    }

    service.status = ServiceStatus.REJECTED;
    service.rejectionReason = reason;
    const saved = await this.serviceRepository.save(service);

    await this.notificationsService.create(
      service.provider.userId,
      NotificationType.SERVICE_REJECTED,
      'Service Needs Changes',
      `"${service.name}" was not approved: ${reason}`,
      { serviceId: service.id, reason },
    );

    return saved;
  }

  async featureService(id: string, featured: boolean): Promise<Service> {
    const service = await this.serviceRepository.findOne({ where: { id } });
    if (!service) {
      throw new NotFoundException('Service not found');
    }

    service.isFeatured = featured;
    return this.serviceRepository.save(service);
  }

  async toggleFeatured(id: string): Promise<Service> {
    const service = await this.serviceRepository.findOne({ where: { id } });
    if (!service) {
      throw new NotFoundException('Service not found');
    }

    service.isFeatured = !service.isFeatured;
    return this.serviceRepository.save(service);
  }

  async deleteService(id: string): Promise<void> {
    const service = await this.serviceRepository.findOne({ where: { id } });
    if (!service) {
      throw new NotFoundException('Service not found');
    }
    await this.serviceRepository.remove(service);
  }

  // Reviews management
  async getReviews(
    page = 1,
    limit = 10,
    filters: { visibility?: 'visible' | 'hidden'; maxRating?: number } = {},
  ): Promise<{ reviews: Review[]; total: number }> {
    const query = this.reviewRepository
      .createQueryBuilder('review')
      .leftJoinAndSelect('review.client', 'client')
      .leftJoinAndSelect('review.service', 'service')
      .leftJoinAndSelect('service.provider', 'provider');

    if (filters.visibility) {
      query.andWhere('review.isVisible = :visible', { visible: filters.visibility === 'visible' });
    }
    if (filters.maxRating) {
      query.andWhere('review.rating <= :maxRating', { maxRating: filters.maxRating });
    }

    const [reviews, total] = await query
      .orderBy('review.createdAt', 'DESC')
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();

    return { reviews, total };
  }

  async toggleReviewVisibility(id: string): Promise<Review> {
    const review = await this.reviewRepository.findOne({ where: { id } });
    if (!review) {
      throw new NotFoundException('Review not found');
    }

    review.isVisible = !review.isVisible;
    const saved = await this.reviewRepository.save(review);
    await recalculateRatings(this.reviewRepository.manager, review.serviceId);
    return saved;
  }

  async deleteReview(id: string): Promise<void> {
    const review = await this.reviewRepository.findOne({ where: { id } });
    if (!review) {
      throw new NotFoundException('Review not found');
    }
    await this.reviewRepository.remove(review);
    await recalculateRatings(this.reviewRepository.manager, review.serviceId);
  }
}
