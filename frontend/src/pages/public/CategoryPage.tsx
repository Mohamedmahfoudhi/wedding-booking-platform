import { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import { Card } from 'primereact/card';
import { Skeleton } from 'primereact/skeleton';
import { Paginator, PaginatorPageChangeEvent } from 'primereact/paginator';
import { Dropdown } from 'primereact/dropdown';
import { categoriesApi, servicesApi } from '../../api/client';
import ServiceCard from '../../components/common/ServiceCard';
import { Category, Service } from '../../types';
import { t, tn } from '../../i18n';

const sortOptions = [
  { label: t('Most Popular'), value: 'popular' },
  { label: t('Price: Low to High'), value: 'price_asc' },
  { label: t('Price: High to Low'), value: 'price_desc' },
  { label: t('Highest Rated'), value: 'rating' },
  { label: t('Newest'), value: 'newest' },
];

export default function CategoryPage() {
  const { slug } = useParams<{ slug: string }>();
  const [category, setCategory] = useState<Category | null>(null);
  const [services, setServices] = useState<Service[]>([]);
  const [loading, setLoading] = useState(true);
  const [totalRecords, setTotalRecords] = useState(0);
  const [page, setPage] = useState(1);
  const [rows] = useState(12);
  const [sortBy, setSortBy] = useState('popular');

  useEffect(() => {
    if (slug) {
      loadCategory();
    }
  }, [slug]);

  useEffect(() => {
    if (slug) {
      loadServices();
    }
  }, [slug, page, sortBy]);

  const loadCategory = async () => {
    try {
      const response = await categoriesApi.getBySlug(slug!);
      setCategory(response.data.data?.category || null);
    } catch (error) {
      console.error('Failed to load category', error);
    }
  };

  const mapSort = (
    value: string,
  ): { sortBy?: string; sortOrder?: 'asc' | 'desc' } => {
    switch (value) {
      case 'price_asc':
        return { sortBy: 'price', sortOrder: 'asc' };
      case 'price_desc':
        return { sortBy: 'price', sortOrder: 'desc' };
      case 'rating':
        return { sortBy: 'rating', sortOrder: 'desc' };
      case 'newest':
        return { sortBy: 'newest', sortOrder: 'desc' };
      default:
        return { sortBy: 'reviews', sortOrder: 'desc' };
    }
  };

  const loadServices = async () => {
    setLoading(true);
    try {
      const response = await servicesApi.search({
        category: slug,
        page,
        limit: rows,
        ...mapSort(sortBy),
      });
      setServices(response.data.data?.services || []);
      setTotalRecords(response.data.data?.meta?.total || 0);
    } catch (error) {
      console.error('Failed to load services', error);
    } finally {
      setLoading(false);
    }
  };

  const onPageChange = (event: PaginatorPageChangeEvent) => {
    setPage(event.page + 1);
  };

  const categoryDescriptions: Record<string, string> = {
    'salles-des-fetes': t('Find the perfect venue for your wedding celebration. From grand ballrooms to intimate gardens.'),
    'photographes': t('Capture every moment of your special day with professional wedding photographers.'),
    'voitures-de-mariage': t('Arrive in style with luxury wedding cars and vintage vehicles.'),
    'notaires': t('Legal services to ensure your marriage is properly documented.'),
    'coiffeurs': t('Look stunning on your wedding day with professional hair styling services.'),
    'robes-costumes': t('Find your dream wedding dress or the perfect suit for the big day.'),
    'bands': t('Live music and entertainment to make your wedding unforgettable.'),
    'decorations': t('Transform your venue with beautiful wedding decorations and flowers.'),
    'traiteurs': t('Delight your guests with exceptional catering and cuisine.'),
    'gateaux': t('Custom wedding cakes and desserts for your celebration.'),
    'fleuristes': t('Beautiful floral arrangements and bouquets for your wedding.'),
  };

  return (
    <div className="surface-ground min-h-screen">
      {/* Category Header */}
      <div className="hero-gradient py-6">
        <div className="container">
          {loading && !category ? (
            <>
              <Skeleton width="200px" height="2rem" className="mb-3" />
              <Skeleton width="400px" />
            </>
          ) : (
            <>
              <h1 className="text-4xl font-bold text-white mb-3">
                {category?.name || t('Category')}
              </h1>
              <p className="text-xl text-white opacity-80 m-0">
                {categoryDescriptions[slug || ''] || category?.description}
              </p>
            </>
          )}
        </div>
      </div>

      <div className="container py-4">
        {/* Results Header */}
        <div className="flex justify-content-between align-items-center mb-4">
          <p className="m-0 text-color-secondary">
            {tn('{{count}} service found', '{{count}} services found', totalRecords)}
          </p>
          <Dropdown
            value={sortBy}
            onChange={(e) => setSortBy(e.value)}
            options={sortOptions}
            className="w-12rem"
          />
        </div>

        {/* Services Grid */}
        <div className="grid">
          {loading ? (
            Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="col-12 md:col-6 lg:col-4">
                <Card>
                  <Skeleton height="200px" className="mb-3" />
                  <Skeleton width="70%" className="mb-2" />
                  <Skeleton width="50%" />
                </Card>
              </div>
            )) ) : services.length === 0 ? (
            <div className="col-12">
              <Card className="text-center py-6">
                <i className="pi pi-inbox text-4xl text-color-secondary mb-3" />
                <h3>{t('No services found')}</h3>
                <p className="text-color-secondary">
                  {t('No services are currently available in this category.')}
                </p>
                <Link to="/search">
                  <i className="pi pi-arrow-left mr-2" />
                  {t('Browse all services')}
                </Link>
              </Card>
            </div>
          ) : (
            services.map((service) => (
              <div key={service.id} className="col-12 md:col-6 lg:col-4">
                <ServiceCard service={service} showCategory={false} />
              </div>
            ))
          )}
        </div>

        {/* Pagination */}
        {totalRecords > rows && (
          <div className="mt-4">
            <Paginator
              first={(page - 1) * rows}
              rows={rows}
              totalRecords={totalRecords}
              onPageChange={onPageChange}
            />
          </div>
        )}
      </div>
    </div>
  );
}
