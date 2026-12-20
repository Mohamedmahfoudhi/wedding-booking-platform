import { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { InputText } from 'primereact/inputtext';
import { Dropdown } from 'primereact/dropdown';
import { InputNumber } from 'primereact/inputnumber';
import { Button } from 'primereact/button';
import { Paginator, PaginatorPageChangeEvent } from 'primereact/paginator';
import { Skeleton } from 'primereact/skeleton';
import { Sidebar } from 'primereact/sidebar';
import { servicesApi, categoriesApi } from '../../api/client';
import ServiceCard from '../../components/common/ServiceCard';
import { Service, Category } from '../../types';
import { t, tn } from '../../i18n';

const locations = [
  { label: t('Tunis'), value: 'tunis' },
  { label: t('Sousse'), value: 'sousse' },
  { label: t('Sfax'), value: 'sfax' },
  { label: t('Monastir'), value: 'monastir' },
  { label: t('Bizerte'), value: 'bizerte' },
  { label: t('Nabeul'), value: 'nabeul' },
  { label: t('Hammamet'), value: 'hammamet' },
  { label: t('Djerba'), value: 'djerba' },
];

const sortOptions = [
  { label: t('Newest'), value: 'newest' },
  { label: t('Price: Low to High'), value: 'price_asc' },
  { label: t('Price: High to Low'), value: 'price_desc' },
  { label: t('Highest Rated'), value: 'rating' },
  { label: t('Most Reviews'), value: 'reviews' },
];

export default function SearchPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [services, setServices] = useState<Service[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [totalRecords, setTotalRecords] = useState(0);
  const [filterSidebarVisible, setFilterSidebarVisible] = useState(false);
  const [query, setQuery] = useState(searchParams.get('q') || '');
  const [selectedCategory, setSelectedCategory] = useState(searchParams.get('category') || '');
  const [selectedLocation, setSelectedLocation] = useState(searchParams.get('location') || '');
  const [priceRange, setPriceRange] = useState<[number, number]>([0, 50000]);
  const [sortBy, setSortBy] = useState(searchParams.get('sort') || 'newest');
  const [page, setPage] = useState(parseInt(searchParams.get('page') || '1', 10));
  const [rows] = useState(12);

  useEffect(() => {
    loadCategories();
    loadServices();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loadCategories = async () => {
    try {
      const response = await categoriesApi.getAll();
      setCategories(response.data?.data?.categories || response.data?.categories || []);
    } catch (error) {
      console.error('Failed to load categories', error);
    }
  };

  const mapSortValue = (sort: string): string | undefined => {
    const sortMap: Record<string, string | undefined> = {
      newest: 'newest',
      price_asc: 'price',
      price_desc: 'price',
      rating: 'rating',
      reviews: 'reviews',
    };
    return sortMap[sort];
  };

  const loadServices = async (overrides?: { sortBy?: string; page?: number; clear?: boolean }) => {
    setLoading(true);
    try {
      const currentSort = overrides?.sortBy || sortBy;
      // `clear` ignores the current filter state, which hasn't re-rendered yet.
      const clear = overrides?.clear === true;
      const response = await servicesApi.search({
        page: overrides?.page || page,
        limit: rows,
        q: clear ? undefined : query.trim() || undefined,
        category: clear ? undefined : selectedCategory || undefined,
        city: clear ? undefined : selectedLocation || undefined,
        priceMin: !clear && priceRange[0] > 0 ? priceRange[0] : undefined,
        priceMax: !clear && priceRange[1] < 50000 ? priceRange[1] : undefined,
        sortBy: mapSortValue(currentSort),
        sortOrder: currentSort === 'price_asc' ? 'asc' : 'desc',
      });
      const data = response.data?.data || response.data;
      setServices(data?.services || []);
      setTotalRecords(data?.meta?.total || data?.total || 0);
    } catch (error) {
      console.error('Failed to load services', error);
    } finally {
      setLoading(false);
    }
  };

  const handleSearch = () => {
    setPage(1);
    updateSearchParams();
    loadServices({ page: 1 });
  };

  const updateSearchParams = () => {
    const params = new URLSearchParams();
    if (query) params.set('q', query);
    if (selectedCategory) params.set('category', selectedCategory);
    if (selectedLocation) params.set('location', selectedLocation);
    if (sortBy !== 'newest') params.set('sort', sortBy);
    if (page > 1) params.set('page', page.toString());
    setSearchParams(params);
  };

  const onPageChange = (event: PaginatorPageChangeEvent) => {
    const newPage = event.page + 1;
    setPage(newPage);
    loadServices({ page: newPage });
  };

  const clearFilters = () => {
    setQuery('');
    setSelectedCategory('');
    setSelectedLocation('');
    setPriceRange([0, 50000]);
    setSortBy('newest');
    setPage(1);
    setSearchParams({});
    loadServices({ page: 1, sortBy: 'newest', clear: true });
  };

  const FilterContent = () => (
    <>
      <div className="provider-sidebar-section">
        <p className="provider-sidebar-title">{t('Category')}</p>
        <Dropdown
          placeholder={t('All Categories')}
          value={selectedCategory}
          onChange={(e) => setSelectedCategory(e.value)}
          options={[
            { label: t('All Categories'), value: '' },
            ...categories.map((c) => ({ label: c.name, value: c.slug })),
          ]}
          className="w-full"
        />
      </div>

      <div className="provider-sidebar-section">
        <p className="provider-sidebar-title">{t('Location')}</p>
        <Dropdown
          placeholder={t('All Locations')}
          value={selectedLocation}
          onChange={(e) => setSelectedLocation(e.value)}
          options={[{ label: t('All Locations'), value: '' }, ...locations]}
          className="w-full"
        />
      </div>

      <div className="provider-sidebar-section">
        <p className="provider-sidebar-title">{t('Price Range (TND)')}</p>
        <div className="flex align-items-center gap-2">
          <InputNumber
            value={priceRange[0]}
            onValueChange={(e) => {
              const newMin = e.value || 0;
              if (newMin < priceRange[1]) setPriceRange([newMin, priceRange[1]]);
            }}
            mode="decimal"
            min={0}
            max={priceRange[1] - 100}
            placeholder={t('Min')}
            className="w-full"
            inputClassName="w-full text-center"
          />
          <span className="text-color-secondary">—</span>
          <InputNumber
            value={priceRange[1]}
            onValueChange={(e) => {
              const newMax = e.value || 50000;
              if (newMax > priceRange[0]) setPriceRange([priceRange[0], newMax]);
            }}
            mode="decimal"
            min={priceRange[0] + 100}
            max={50000}
            placeholder={t('Max')}
            className="w-full"
            inputClassName="w-full text-center"
          />
        </div>
      </div>

      <div className="provider-sidebar-section">
        <Button
          label={t('Apply filters')}
          icon="pi pi-check"
          onClick={() => {
            handleSearch();
            setFilterSidebarVisible(false);
          }}
          className="w-full mb-2"
        />
        <Button
          label={t('Clear all')}
          icon="pi pi-times"
          onClick={clearFilters}
          className="p-button-outlined w-full"
        />
      </div>
    </>
  );
  return (
    <div className="surface-ground min-h-screen">
      <div className="dashboard-hero dashboard-hero--compact">
        <div className="container">
          <p className="dashboard-hero-greeting">{t('Discover')}</p>
          <h1 className="dashboard-hero-title">{t('Find your perfect service')}</h1>
          <p className="dashboard-hero-subtitle">
            {t('Browse venues, photographers, caterers and more across Tunisia.')}
          </p>
        </div>
      </div>

      <div className="container">
        <div className="search-toolbar">
          <span className="p-input-icon-left">
            <i className="pi pi-search" />
            <InputText
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('Search venues, photographers, caterers...')}
              className="w-full"
              onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
            />
          </span>
          <Button label={t('Search')} icon="pi pi-search" onClick={handleSearch} />
          <Button
            label={t('Filters')}
            icon="pi pi-filter"
            className="p-button-outlined md:hidden"
            onClick={() => setFilterSidebarVisible(true)}
          />
        </div>

        <div className="grid dashboard-content pb-4">
          {/* Desktop filters */}
          <div className="col-12 md:col-4 lg:col-3 hidden md:block">
            <div className="provider-sidebar">
              <FilterContent />
            </div>
          </div>

          {/* Mobile filters */}
          <Sidebar
            visible={filterSidebarVisible}
            onHide={() => setFilterSidebarVisible(false)}
            className="w-full md:w-20rem"
            header={<span className="font-semibold text-lg">{t('Filters')}</span>}
          >
            <FilterContent />
          </Sidebar>

          {/* Results */}
          <div className="col-12 md:col-8 lg:col-9">
            <div className="search-sort-row">
              <p className="search-sort-count">
                {tn('{{count}} service found', '{{count}} services found', totalRecords)}
              </p>
              <Dropdown
                value={sortBy}
                onChange={(e) => {
                  setSortBy(e.value);
                  loadServices({ sortBy: e.value });
                }}
                options={sortOptions}
              />
            </div>

            <div className="grid">
              {loading ? (
                Array.from({ length: 6 }).map((_, i) => (
                  <div key={i} className="col-12 md:col-6 lg:col-4">
                    <Skeleton height="280px" style={{ borderRadius: 12 }} />
                  </div>
                )) ) : services.length === 0 ? (
                <div className="col-12">
                  <div className="dashboard-panel">
                    <div className="dashboard-empty" style={{ padding: '3rem 1rem' }}>
                      <div className="dashboard-empty-icon">
                        <i className="pi pi-search" />
                      </div>
                      <h3 style={{ margin: '0 0 0.5rem 0', color: 'var(--text-color)' }}>
                        {t('No services found')}
                      </h3>
                      <p>{t('Try adjusting your search or filter criteria.')}</p>
                      <Button
                        label={t('Clear filters')}
                        icon="pi pi-times"
                        onClick={clearFilters}
                        className="p-button-outlined"
                      />
                    </div>
                  </div>
                </div>
              ) : (
                services.map((service) => (
                  <div key={service.id} className="col-12 md:col-6 lg:col-4 mb-3">
                    <ServiceCard service={service} />
                  </div>
                ))
              )}
            </div>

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
      </div>
    </div>
  );
}
