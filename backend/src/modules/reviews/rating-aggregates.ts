import { EntityManager } from 'typeorm';
import { Review } from '../../database/entities/review.entity';
import { Service } from '../../database/entities/service.entity';
import { ProviderProfile } from '../../database/entities/provider-profile.entity';

interface RatingRow {
  avgRating: string | null;
  reviewCount: string;
}

const toAggregate = (row: RatingRow | undefined) => ({
  avgRating: row?.avgRating ? Math.round(Number(row.avgRating) * 100) / 100 : 0,
  reviewCount: Number(row?.reviewCount ?? 0),
});

/**
 * Recomputes the denormalized rating counters of a service AND of its
 * provider from visible reviews. Call after any review is created, edited,
 * hidden, shown or deleted.
 */
export async function recalculateRatings(
  manager: EntityManager,
  serviceId: string,
): Promise<void> {
  const reviews = manager.getRepository(Review);

  const serviceRow = await reviews
    .createQueryBuilder('review')
    .select('AVG(review.rating)', 'avgRating')
    .addSelect('COUNT(review.id)', 'reviewCount')
    .where('review.serviceId = :serviceId', { serviceId })
    .andWhere('review.isVisible = true')
    .getRawOne<RatingRow>();

  await manager.getRepository(Service).update(serviceId, toAggregate(serviceRow));

  const service = await manager
    .getRepository(Service)
    .findOne({ where: { id: serviceId }, select: ['id', 'providerId'] });
  if (!service) return;

  const providerRow = await reviews
    .createQueryBuilder('review')
    .innerJoin('review.service', 'service')
    .select('AVG(review.rating)', 'avgRating')
    .addSelect('COUNT(review.id)', 'reviewCount')
    .where('service.providerId = :providerId', { providerId: service.providerId })
    .andWhere('review.isVisible = true')
    .getRawOne<RatingRow>();

  await manager
    .getRepository(ProviderProfile)
    .update(service.providerId, toAggregate(providerRow));
}
