import { Link } from 'react-router-dom';
import { Rating } from 'primereact/rating';
import { Service } from '../../types';
import { priceLabel } from '../../utils/pricing';
import { t } from '../../i18n';

/**
 * The one service card used across the public site (home, search, category,
 * provider profile, favourites): photo first, then name, place, rating, price.
 */
export default function ServiceCard({
  service,
  showCategory = true,
}: {
  service: Service;
  showCategory?: boolean;
}) {
  const image = service.images?.find((img) => img.isPrimary)?.url ?? service.images?.[0]?.url;
  const rating = Number(service.avgRating) || 0;
  const city = service.provider?.city || service.location;
  return (
    <Link to={`/services/${service.id}`} className="provider-service-card service-card-unified">
      <div
        className="provider-service-image"
        style={image ? { backgroundImage: `url(${image})` } : undefined}
        role={image ? 'img' : undefined}
        aria-label={image ? service.name : undefined}
      >
        {!image && (
          <div className="provider-service-image-empty">
            <i className="pi pi-image" aria-hidden="true" />
          </div>
        )}
        {service.isFeatured && <span className="service-card-badge">{t('Featured')}</span>}
      </div>
      <div className="provider-service-body">
        <div className="flex align-items-center gap-2 mb-2 flex-wrap" style={{ rowGap: '0.25rem' }}>
          {showCategory && service.category?.name && (
            <span className="provider-service-chip">{service.category.name}</span>
          )}
          {city && (
            <span className="text-xs text-color-secondary">
              <i className="pi pi-map-marker mr-1" aria-hidden="true" />
              {city}
            </span>
          )}
        </div>
        <h3 className="provider-service-name">{service.name}</h3>
        {service.provider?.businessName && (
          <p className="service-card-provider">
            {service.provider.businessName}
            {service.provider.isVerified && (
              <i className="pi pi-verified ml-1" title={t('Verified by WeddingBook')} aria-label={t('Verified')} />
            )}
          </p>
        )}
        <div className="provider-service-footer">
          <span className="provider-service-rating">
            {service.reviewCount ? (
              <>
                <Rating value={rating} readOnly cancel={false} stars={5} aria-label={t('Rated {{rating}} out of 5', { rating: rating.toFixed(1) })} />
                ({service.reviewCount})
              </>
            ) : (
              <span className="text-xs text-color-secondary">{t('New')}</span>
            )}
          </span>
          <span className="provider-service-price">{priceLabel(service)}</span>
        </div>
      </div>
    </Link>
  );
}
