import {
  Injectable,
  NotFoundException,
  ForbiddenException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import slugify from 'slugify';
import { Service, ServiceStatus } from '../../database/entities/service.entity';
import { ServiceImage } from '../../database/entities/service-image.entity';
import { ServicePackage } from '../../database/entities/service-package.entity';
import { ProviderProfile } from '../../database/entities/provider-profile.entity';
import { CreateServiceDto } from './dto/create-service.dto';
import { UpdateServiceDto } from './dto/update-service.dto';
import { ServiceFiltersDto } from './dto/service-filters.dto';
import { CreatePackageDto } from './dto/create-package.dto';
import { BillingService } from '../billing/billing.service';
import { Booking } from '../../database/entities/booking.entity';

const todayLocal = () => {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
};

/** Public listings show the Featured badge for admin-featured and paid placements alike. */
function markFeatured(service: Service): Service {
  if (!service.isFeatured && service.featuredUntil && service.featuredUntil >= todayLocal()) {
    service.isFeatured = true;
  }
  return service;
}

/** Escapes LIKE wildcards so user input is matched literally. */
function escapeLike(value: string): string {
  return value.replace(/[%_\\]/g, '\\$&');
}

@Injectable()
export class ServicesService {
  constructor(
    @InjectRepository(Service)
    private readonly serviceRepository: Repository<Service>,
    @InjectRepository(ServiceImage)
    private readonly imageRepository: Repository<ServiceImage>,
    @InjectRepository(ServicePackage)
    private readonly packageRepository: Repository<ServicePackage>,
    @InjectRepository(ProviderProfile)
    private readonly providerRepository: Repository<ProviderProfile>,
    private readonly billingService: BillingService,
  ) {}

  async create(providerId: string, createDto: CreateServiceDto & { images?: { url: string }[]; packages?: { name: string; description?: string; price: number }[] }): Promise<Service> {
    // Plan limits: number of services and photos per service
    await this.billingService.assertCanAddService(providerId);
    await this.billingService.assertPhotoLimit(providerId, createDto.images?.length ?? 0);

    // Generate unique slug
    let slug = slugify(createDto.name, { lower: true, strict: true });
    const existingSlug = await this.serviceRepository.findOne({
      where: { slug, providerId },
    });
    if (existingSlug) {
      slug = `${slug}-${Date.now()}`;
    }

    // Extract images and packages from DTO
    const { images, packages, ...serviceData } = createDto;

    const service = this.serviceRepository.create({
      ...serviceData,
      providerId,
      slug,
      status: ServiceStatus.PENDING,
    });

    const savedService = await this.serviceRepository.save(service);

    // Add images if provided
    if (images && images.length > 0) {
      const imageEntities = images.map((img, index) =>
        this.imageRepository.create({
          serviceId: savedService.id,
          url: img.url,
          isPrimary: index === 0,
          displayOrder: index,
        })
      );
      await this.imageRepository.save(imageEntities);
    }

    // Add packages if provided
    if (packages && packages.length > 0) {
      const packageEntities = packages.map((pkg, index) =>
        this.packageRepository.create({
          serviceId: savedService.id,
          name: pkg.name,
          description: pkg.description || '',
          price: pkg.price,
          displayOrder: index,
        })
      );
      await this.packageRepository.save(packageEntities);
    }

    // Return the service with relations
    return this.findById(savedService.id);
  }

  async findById(id: string): Promise<Service> {
    const service = await this.serviceRepository.findOne({
      where: { id },
      relations: ['provider', 'provider.user', 'category', 'images', 'packages'],
    });

    if (!service) {
      throw new NotFoundException('Service not found');
    }

    return service;
  }

  /** Public detail: approved, visible services only, with their active packages. */
  async findPublicById(id: string): Promise<Service> {
    const service = await this.findById(id);
    if (service.status !== ServiceStatus.APPROVED || !service.isActive) {
      throw new NotFoundException('Service not found');
    }
    service.packages = (service.packages || [])
      .filter((pkg) => pkg.isActive)
      .sort((a, b) => a.displayOrder - b.displayOrder);
    return markFeatured(service);
  }

  async findByIdForProvider(id: string, providerId: string): Promise<Service> {
    const service = await this.findById(id);

    if (service.providerId !== providerId) {
      throw new ForbiddenException('You do not have access to this service');
    }

    return service;
  }

  async update(
    id: string,
    providerId: string,
    updateDto: UpdateServiceDto & { images?: { url: string }[]; packages?: { name: string; description?: string; price: number }[] },
  ): Promise<Service> {
    const service = await this.findByIdForProvider(id, providerId);

    // Extract images and packages from DTO to handle separately
    const { images, packages, ...serviceData } = updateDto;

    // Photo limit applies only when photos are added, so services created
    // before a plan change (or a downgrade) can still be edited.
    if (images !== undefined) {
      const currentCount = await this.imageRepository.count({ where: { serviceId: id } });
      if (images.length > currentCount) {
        await this.billingService.assertPhotoLimit(providerId, images.length);
      }
    }

    // If updating name, update slug
    if (serviceData.name && serviceData.name !== service.name) {
      let slug = slugify(serviceData.name, { lower: true, strict: true });
      const existingSlug = await this.serviceRepository.findOne({
        where: { slug, providerId },
      });
      if (existingSlug && existingSlug.id !== id) {
        slug = `${slug}-${Date.now()}`;
      }
      (serviceData as Partial<Service>).slug = slug;
    }

    // Editing a rejected service resubmits it for review (a visibility toggle
    // alone does not).
    const isContentEdit =
      images !== undefined ||
      packages !== undefined ||
      Object.keys(serviceData).some((key) => key !== 'isActive');
    if (service.status === ServiceStatus.REJECTED && isContentEdit) {
      service.status = ServiceStatus.PENDING;
    }

    Object.assign(service, serviceData);
    const savedService = await this.serviceRepository.save(service);

    // Handle images update if provided
    if (images !== undefined) {
      // Remove existing images
      await this.imageRepository.delete({ serviceId: id });

      // Add new images
      if (images.length > 0) {
        const imageEntities = images.map((img, index) =>
          this.imageRepository.create({
            serviceId: id,
            url: img.url,
            publicId: (img as { publicId?: string }).publicId,
            isPrimary: index === 0,
            displayOrder: index,
          })
        );
        await this.imageRepository.save(imageEntities);
      }
    }

    // Packages are updated in place so bookings keep pointing at them
    if (packages !== undefined) {
      await this.syncPackages(id, packages);
    }

    // Return the updated service with its active packages
    const updated = await this.findById(id);
    updated.packages = (updated.packages || []).filter((pkg) => pkg.isActive);
    return updated;
  }

  async delete(id: string, providerId: string): Promise<void> {
    const service = await this.findByIdForProvider(id, providerId);
    await this.serviceRepository.remove(service);
  }

  async findByProvider(
    providerId: string,
    page = 1,
    limit = 10,
  ): Promise<{ services: Service[]; total: number }> {
    const [services, total] = await this.serviceRepository.findAndCount({
      where: { providerId },
      relations: ['category', 'images'],
      skip: (page - 1) * limit,
      take: limit,
      order: { createdAt: 'DESC' },
    });

    return { services, total };
  }

  async search(
    filters: ServiceFiltersDto,
  ): Promise<{ services: Service[]; total: number }> {
    const query = this.serviceRepository.createQueryBuilder('service')
      .leftJoinAndSelect('service.provider', 'provider')
      .leftJoinAndSelect('provider.user', 'user')
      .leftJoinAndSelect('service.category', 'category')
      .leftJoinAndSelect('service.images', 'images')
      .where('service.status = :status', { status: ServiceStatus.APPROVED })
      .andWhere('service.isActive = :isActive', { isActive: true });

    // Category filter
    if (filters.category) {
      query.andWhere('category.slug = :categorySlug', {
        categorySlug: filters.category,
      });
    }

    // Free-text search
    const term = filters.q?.trim();
    if (term) {
      query.andWhere(
        `(service.name ILIKE :term
          OR service.description ILIKE :term
          OR provider.businessName ILIKE :term
          OR category.name ILIKE :term)`,
        { term: `%${escapeLike(term)}%` },
      );
    }

    // Location filters. City is typed free-text by providers (provider.city)
    // and picked from a list on the service form (service.location), so match
    // either, case-insensitively.
    if (filters.city) {
      query.andWhere(
        '(LOWER(provider.city) = LOWER(:city) OR LOWER(service.location) = LOWER(:city))',
        { city: filters.city.trim() },
      );
    }

    if (filters.governorate) {
      query.andWhere('LOWER(provider.governorate) = LOWER(:governorate)', {
        governorate: filters.governorate.trim(),
      });
    }

    // Price range
    if (filters.priceMin !== undefined) {
      query.andWhere('service.basePrice >= :priceMin', {
        priceMin: filters.priceMin,
      });
    }

    if (filters.priceMax !== undefined) {
      query.andWhere('service.basePrice <= :priceMax', {
        priceMax: filters.priceMax,
      });
    }

    // Rating filter
    if (filters.ratingMin !== undefined) {
      query.andWhere('service.avgRating >= :ratingMin', {
        ratingMin: filters.ratingMin,
      });
    }

    // Capacity filter
    if (filters.capacity !== undefined) {
      query.andWhere(
        '(service.capacityMin IS NULL OR service.capacityMin <= :capacity)',
        { capacity: filters.capacity },
      );
      query.andWhere(
        '(service.capacityMax IS NULL OR service.capacityMax >= :capacity)',
        { capacity: filters.capacity },
      );
    }

    // Featured only
    if (filters.featured) {
      query.andWhere('service.isFeatured = :isFeatured', { isFeatured: true });
    }

    // Sorting
    const sortField = filters.sortBy || 'createdAt';
    const sortOrder = filters.sortOrder === 'asc' ? 'ASC' : 'DESC';

    // Default (relevance) order puts paid placements first, then higher plans.
    // An explicit sort chosen by the user (price, rating, reviews) is never overridden.
    const isDefaultOrder = !filters.sortBy || filters.sortBy === 'newest';
    if (isDefaultOrder) {
      query
        .orderBy('service.featuredUntil', 'DESC', 'NULLS LAST')
        .addOrderBy('provider.searchRank', 'DESC')
        .addOrderBy('service.createdAt', sortOrder);
    }

    switch (isDefaultOrder ? 'boosted' : sortField) {
      case 'boosted':
        break;
      case 'price':
        query.orderBy('service.basePrice', sortOrder);
        break;
      case 'rating':
        query.orderBy('service.avgRating', sortOrder);
        break;
      case 'reviews':
        query.orderBy('service.reviewCount', sortOrder);
        break;
      default:
        query.orderBy('service.createdAt', sortOrder);
    }

    const page = filters.page || 1;
    const limit = filters.limit || 12;

    const [services, total] = await query
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();

    return { services: services.map(markFeatured), total };
  }

  async getFeatured(limit = 8): Promise<Service[]> {
    // Paid placements running today first, then services an admin featured.
    const services = await this.serviceRepository
      .createQueryBuilder('service')
      .leftJoinAndSelect('service.provider', 'provider')
      .leftJoinAndSelect('service.category', 'category')
      .leftJoinAndSelect('service.images', 'images')
      .where('service.status = :status', { status: ServiceStatus.APPROVED })
      .andWhere('service.isActive = true')
      .andWhere('(service.isFeatured = true OR service.featuredUntil >= :today)', { today: todayLocal() })
      .orderBy('service.featuredUntil', 'DESC', 'NULLS LAST')
      .addOrderBy('service.createdAt', 'DESC')
      .take(limit)
      .getMany();
    return services.map(markFeatured);
  }

  // Image management
  async addImages(
    serviceId: string,
    providerId: string,
    images: { url: string; publicId?: string }[],
  ): Promise<ServiceImage[]> {
    await this.findByIdForProvider(serviceId, providerId);

    const existingImages = await this.imageRepository.count({
      where: { serviceId },
    });
    await this.billingService.assertPhotoLimit(providerId, existingImages + images.length);

    const newImages = images.map((img, index) =>
      this.imageRepository.create({
        serviceId,
        url: img.url,
        publicId: img.publicId,
        displayOrder: existingImages + index,
        isPrimary: existingImages === 0 && index === 0,
      }),
    );

    return this.imageRepository.save(newImages);
  }

  async deleteImage(
    serviceId: string,
    imageId: string,
    providerId: string,
  ): Promise<void> {
    await this.findByIdForProvider(serviceId, providerId);

    const image = await this.imageRepository.findOne({
      where: { id: imageId, serviceId },
    });

    if (!image) {
      throw new NotFoundException('Image not found');
    }

    await this.imageRepository.remove(image);
  }

  async setPrimaryImage(
    serviceId: string,
    imageId: string,
    providerId: string,
  ): Promise<void> {
    await this.findByIdForProvider(serviceId, providerId);

    // Reset all images
    await this.imageRepository.update({ serviceId }, { isPrimary: false });

    // Set new primary
    await this.imageRepository.update(
      { id: imageId, serviceId },
      { isPrimary: true },
    );
  }

  // Package management
  async addPackage(
    serviceId: string,
    providerId: string,
    createDto: CreatePackageDto,
  ): Promise<ServicePackage> {
    await this.findByIdForProvider(serviceId, providerId);

    const existingPackages = await this.packageRepository.count({
      where: { serviceId },
    });

    const pkg = this.packageRepository.create({
      ...createDto,
      serviceId,
      displayOrder: existingPackages,
    });

    return this.packageRepository.save(pkg);
  }

  async updatePackage(
    serviceId: string,
    packageId: string,
    providerId: string,
    updateDto: Partial<CreatePackageDto>,
  ): Promise<ServicePackage> {
    await this.findByIdForProvider(serviceId, providerId);

    const pkg = await this.packageRepository.findOne({
      where: { id: packageId, serviceId },
    });

    if (!pkg) {
      throw new NotFoundException('Package not found');
    }

    Object.assign(pkg, updateDto);
    return this.packageRepository.save(pkg);
  }

  async deletePackage(
    serviceId: string,
    packageId: string,
    providerId: string,
  ): Promise<void> {
    await this.findByIdForProvider(serviceId, providerId);

    const pkg = await this.packageRepository.findOne({
      where: { id: packageId, serviceId },
    });

    if (!pkg) {
      throw new NotFoundException('Package not found');
    }

    await this.retirePackage(pkg);
  }

  /** True when a booking references the package (as its package or in its add-ons). */
  private async isPackageBooked(packageId: string): Promise<boolean> {
    const count = await this.packageRepository.manager
      .getRepository(Booking)
      .createQueryBuilder('booking')
      .where('booking.packageId = :packageId', { packageId })
      .orWhere('booking.addons @> :needle::jsonb', { needle: JSON.stringify([{ id: packageId }]) })
      .getCount();
    return count > 0;
  }

  /** Deletes a package, or hides it when bookings still reference it. */
  private async retirePackage(pkg: ServicePackage): Promise<void> {
    if (await this.isPackageBooked(pkg.id)) {
      await this.packageRepository.update(pkg.id, { isActive: false });
    } else {
      await this.packageRepository.remove(pkg);
    }
  }

  /**
   * Makes a service's active packages match the list sent by the form:
   * known ids are updated, new entries created, missing ones retired.
   */
  private async syncPackages(
    serviceId: string,
    incoming: { id?: string; name: string; description?: string; price: number }[],
  ): Promise<void> {
    const existing = await this.packageRepository.find({ where: { serviceId } });
    const byId = new Map(existing.map((pkg) => [pkg.id, pkg]));
    const keep = new Set<string>();

    for (const [index, item] of incoming.entries()) {
      const current = item.id ? byId.get(item.id) : undefined;
      if (current) {
        keep.add(current.id);
        Object.assign(current, {
          name: item.name,
          description: item.description || '',
          price: item.price,
          displayOrder: index,
          isActive: true,
        });
        await this.packageRepository.save(current);
      } else {
        await this.packageRepository.save(
          this.packageRepository.create({
            serviceId,
            name: item.name,
            description: item.description || '',
            price: item.price,
            displayOrder: index,
          }),
        );
      }
    }

    for (const pkg of existing) {
      if (!keep.has(pkg.id) && pkg.isActive) {
        await this.retirePackage(pkg);
      }
    }
  }

  // Admin operations
  async approveService(id: string): Promise<Service> {
    const service = await this.findById(id);
    service.status = ServiceStatus.APPROVED;
    service.rejectionReason = '';
    return this.serviceRepository.save(service);
  }

  async rejectService(id: string, reason: string): Promise<Service> {
    const service = await this.findById(id);
    service.status = ServiceStatus.REJECTED;
    service.rejectionReason = reason;
    return this.serviceRepository.save(service);
  }

  async featureService(id: string, featured: boolean): Promise<Service> {
    const service = await this.findById(id);
    service.isFeatured = featured;
    return this.serviceRepository.save(service);
  }

  async incrementViewCount(id: string): Promise<void> {
    await this.serviceRepository.increment({ id }, 'viewCount', 1);
  }

  async updateRating(serviceId: string): Promise<void> {
    const result = await this.serviceRepository
      .createQueryBuilder('service')
      .leftJoin('service.reviews', 'review')
      .select('AVG(review.rating)', 'avgRating')
      .addSelect('COUNT(review.id)', 'reviewCount')
      .where('service.id = :serviceId', { serviceId })
      .andWhere('review.isVisible = :isVisible', { isVisible: true })
      .getRawOne();

    await this.serviceRepository.update(serviceId, {
      avgRating: result.avgRating || 0,
      reviewCount: parseInt(result.reviewCount) || 0,
    });
  }
}
