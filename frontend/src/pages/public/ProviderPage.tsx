import { useState, useEffect } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { Button } from 'primereact/button';
import { Rating } from 'primereact/rating';
import { TabView, TabPanel } from 'primereact/tabview';
import { Skeleton } from 'primereact/skeleton';
import { providersApi, servicesApi } from '../../api/client';
import { ProviderProfile, Service, Review } from '../../types';
import { formatDate } from '../../utils/format';
import { reviewerName } from '../../utils/reviews';
import { socialUrl } from '../../utils/places';
import ServiceCard from '../../components/common/ServiceCard';
import { useAppSelector } from '../../store/hooks';
import { t, tn } from '../../i18n';

export default function ProviderPage() {
  const { slug } = useParams<{ slug: string }>();
  const navigate = useNavigate();
  const { isAuthenticated } = useAppSelector((state) => state.auth);
  const [provider, setProvider] = useState<ProviderProfile | null>(null);
  const [services, setServices] = useState<Service[]>([]);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [loading, setLoading] = useState(true);
  const [totalReviews, setTotalReviews] = useState(0);
  const [avgRating, setAverageRating] = useState(0);

  useEffect(() => {
    if (slug) {
      loadProvider();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug]);

  const loadProvider = async () => {
    try {
      const response = await providersApi.getBySlug(slug!);
      const providerData = response.data.data?.provider;
      if (!providerData) {
        navigate('/404');
        return;
      }
      setProvider(providerData);
      const providerServices: Service[] = providerData.services || [];
      setServices(providerServices);
      await loadReviews(providerServices);
    } catch (error) {
      console.error('Failed to load provider', error);
      navigate('/404');
    } finally {
      setLoading(false);
    }
  };

  const loadReviews = async (providerServices: Service[]) => {
    if (providerServices.length === 0) return;
    try {
      const responses = await Promise.all(
        providerServices.map((s) => servicesApi.getReviews(s.id)),
      );
      const all: Review[] = responses.flatMap(
        (r) => r.data.data?.reviews || [],
      );
      setReviews(all);
      setTotalReviews(all.length);
      if (all.length > 0) {
        const avg = all.reduce((sum, r) => sum + r.rating, 0) / all.length;
        setAverageRating(Math.round(avg * 10) / 10);
      }
    } catch (error) {
      console.error('Failed to load reviews', error);
    }
  };

  const handleContact = () => {
    if (!isAuthenticated) {
      navigate('/login');
      return;
    }
    navigate(`/account/messages?provider=${provider?.id}`);
  };

  if (loading) {
    return (
      <div className="provider-page">
        <div className="provider-hero" />
        <div className="container">
          <div className="provider-identity">
            <Skeleton shape="circle" size="128px" />
            <div style={{ flex: 1, paddingBottom: '0.75rem' }}>
              <Skeleton width="260px" height="1.875rem" className="mb-2" />
              <Skeleton width="140px" height="1rem" />
            </div>
          </div>
          <div className="grid">
            <div className="col-12 lg:col-4">
              <Skeleton height="320px" style={{ borderRadius: 14 }} />
            </div>
            <div className="col-12 lg:col-8">
              <Skeleton height="320px" style={{ borderRadius: 14 }} />
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (!provider) {
    return (
      <div className="container py-4 text-center">
        <h2>{t('Provider not found')}</h2>
        <Link to="/search">
          <Button label={t('Browse Services')} />
        </Link>
      </div>
    );
  }

  return (
    <div className="provider-page">
      <div
        className="provider-hero"
        style={
          provider.coverImage
            ? { backgroundImage: `url(${provider.coverImage})` }
            : undefined
        }
      >
        <div className="provider-hero-action">
          <Button
            label={t('Contact provider')}
            icon="pi pi-comments"
            onClick={handleContact}
          />
        </div>
      </div>

      <div className="container">
        <div className="provider-identity">
          <div className="provider-logo">
            <div
              className="provider-logo-inner"
              style={
                provider.logo
                  ? { backgroundImage: `url(${provider.logo})` }
                  : undefined
              }
            >
              {!provider.logo && (provider.businessName?.charAt(0) || 'P')}
            </div>
          </div>

          <div className="provider-identity-main">
            <h1 className="provider-name">{provider.businessName}</h1>
            <div className="provider-identity-meta">
              {totalReviews > 0 ? (
                <span className="provider-rating">
                  <i className="pi pi-star-fill" />
                  <strong>{avgRating.toFixed(1)}</strong>
                  <span className="provider-review-count">
                    ({tn('{{count}} review', '{{count}} reviews', totalReviews)})
                  </span>
                </span>
              ) : (
                <span className="provider-badge">
                  <i className="pi pi-sparkles" />
                  {t('New')}
                </span>
              )}
              {provider.isVerified && (
                <span className="provider-badge provider-badge--verified">
                  <i className="pi pi-verified" />
                  {t('Verified')}
                </span>
              )}
              {provider.city && (
                <span className="provider-badge">
                  <i className="pi pi-map-marker" />
                  {provider.city}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Stats */}
        <div className="provider-stats">
          <div className="provider-stat">
            <div className="provider-stat-icon"><i className="pi pi-briefcase" /></div>
            <div>
              <p className="provider-stat-label">{t('Services')}</p>
              <p className="provider-stat-value">{services.length}</p>
            </div>
          </div>
          <div className="provider-stat">
            <div className="provider-stat-icon"><i className="pi pi-star-fill" /></div>
            <div>
              <p className="provider-stat-label">{t('Rating')}</p>
              <p className="provider-stat-value">{avgRating ? avgRating.toFixed(1) : '—'}</p>
            </div>
          </div>
          <div className="provider-stat">
            <div className="provider-stat-icon"><i className="pi pi-comment" /></div>
            <div>
              <p className="provider-stat-label">{t('Reviews')}</p>
              <p className="provider-stat-value">{totalReviews}</p>
            </div>
          </div>
          <div className="provider-stat">
            <div className="provider-stat-icon"><i className="pi pi-calendar" /></div>
            <div>
              <p className="provider-stat-label">{t('On platform since')}</p>
              <p className="provider-stat-value">
                {provider.createdAt
                  ? new Date(provider.createdAt).getFullYear()
                  : '—'}
              </p>
            </div>
          </div>
        </div>

        <div className="grid">
          {/* Sidebar */}
          <div className="col-12 lg:col-4">
            <div className="provider-sidebar">
              <div className="provider-sidebar-section">
                <p className="provider-sidebar-title">{t('Contact')}</p>
                {provider.phone && (
                  <div className="provider-contact-row">
                    <div className="provider-contact-icon"><i className="pi pi-phone" /></div>
                    <div>
                      <span className="provider-contact-label">{t('Phone')}</span>
                      <p className="provider-contact-value">{provider.phone}</p>
                    </div>
                  </div>
                )}
                {provider.email && (
                  <div className="provider-contact-row">
                    <div className="provider-contact-icon"><i className="pi pi-envelope" /></div>
                    <div>
                      <span className="provider-contact-label">{t('Email')}</span>
                      <p className="provider-contact-value">
                        <a href={`mailto:${provider.email}`}>{provider.email}</a>
                      </p>
                    </div>
                  </div>
                )}
                {provider.website && (
                  <div className="provider-contact-row">
                    <div className="provider-contact-icon"><i className="pi pi-globe" /></div>
                    <div>
                      <span className="provider-contact-label">{t('Website')}</span>
                      <p className="provider-contact-value">
                        <a href={provider.website} target="_blank" rel="noopener noreferrer">
                          {t('Visit site')} <i className="pi pi-external-link text-xs" />
                        </a>
                      </p>
                    </div>
                  </div>
                )}
              </div>

              {(socialUrl('instagram', provider.instagram) || socialUrl('facebook', provider.facebook)) && (
                <div className="provider-sidebar-section">
                  <p className="provider-sidebar-title">{t('Follow')}</p>
                  <div className="flex gap-2">
                    {socialUrl('instagram', provider.instagram) && (
                      <a
                        href={socialUrl('instagram', provider.instagram)!}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="p-button p-button-outlined p-button-sm no-underline"
                      >
                        <i className="pi pi-instagram mr-2" aria-hidden="true" /> {t('Instagram')}
                      </a>
                    )}
                    {socialUrl('facebook', provider.facebook) && (
                      <a
                        href={socialUrl('facebook', provider.facebook)!}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="p-button p-button-outlined p-button-sm no-underline"
                      >
                        <i className="pi pi-facebook mr-2" aria-hidden="true" /> {t('Facebook')}
                      </a>
                    )}
                  </div>
                </div>
              )}

              {(provider.address || provider.city || provider.governorate) && (
                <div className="provider-sidebar-section">
                  <p className="provider-sidebar-title">{t('Location')}</p>
                  <div className="provider-contact-row">
                    <div className="provider-contact-icon"><i className="pi pi-map-marker" /></div>
                    <div>
                      <span className="provider-contact-label">{t('Address')}</span>
                      <p className="provider-contact-value">
                        {[provider.address, provider.city, provider.governorate]
                          .filter(Boolean)
                          .join(', ')}
                      </p>
                    </div>
                  </div>
                </div>
              )}

              <div className="provider-sidebar-section">
                <Button
                  label={t('Send a message')}
                  icon="pi pi-comments"
                  className="w-full"
                  onClick={handleContact}
                />
              </div>
            </div>
          </div>

          {/* Main content */}
          <div className="col-12 lg:col-8">
            <div className="provider-main">
              <TabView>
                <TabPanel header={t('About')}>
                  <h3 className="provider-about-title">{t('About')} {provider.businessName}</h3>
                  {provider.description ? (
                    <p className="provider-about-text">{provider.description}</p>
                  ) : (
                    <div className="service-empty">
                      <i className="pi pi-align-left" />
                      <p>{t('No description provided.')}</p>
                    </div>
                  )}
                </TabPanel>

                <TabPanel header={t('Services ({{count}})', { count: services.length })}>
                  {services.length > 0 ? (
                    <div className="grid">
                      {services.map((service) => (
                        <div key={service.id} className="col-12 md:col-6">
                          <ServiceCard service={service} />
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="service-empty">
                      <i className="pi pi-briefcase" />
                      <p>{t('No services available yet.')}</p>
                    </div>
                  )}
                </TabPanel>

                <TabPanel header={t('Reviews ({{count}})', { count: totalReviews })}>
                  {reviews.length > 0 ? (
                    <div>
                      {reviews.map((review) => (
                        <div key={review.id} className="service-review">
                          <div className="service-review-head">
                            <div className="service-review-user">
                              <div className="service-review-avatar">
                                {review.client?.firstName?.charAt(0) || 'U'}
                              </div>
                              <div>
                                <div className="service-review-name">
                                  {reviewerName(review.client)}
                                  <span className="review-verified" title={t('Written after a booking completed on WeddingBook')}>
                                    <i className="pi pi-verified" aria-hidden="true" /> {t('Verified booking')}
                                  </span>
                                </div>
                                <span className="service-review-date">
                                  {review.service?.name && `${review.service.name} · `}
                                  {formatDate(review.createdAt)}
                                </span>
                              </div>
                            </div>
                            <Rating value={review.rating} readOnly cancel={false} />
                          </div>
                          {review.comment && (
                            <p className="service-review-comment">{review.comment}</p>
                          )}
                          {review.providerResponse && (
                            <div className="service-review-response">
                              <span className="service-review-response-label">
                                {t('Provider response')}
                              </span>
                              <p>{review.providerResponse}</p>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="service-empty">
                      <i className="pi pi-comment" />
                      <p>{t('No reviews yet.')}</p>
                    </div>
                  )}
                </TabPanel>
              </TabView>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
