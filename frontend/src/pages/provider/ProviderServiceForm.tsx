import { useState, useEffect, useRef, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { InputText } from 'primereact/inputtext';
import { InputTextarea } from 'primereact/inputtextarea';
import { InputNumber } from 'primereact/inputnumber';
import { Dropdown } from 'primereact/dropdown';
import { Button } from 'primereact/button';
import { FileUpload, FileUploadHandlerEvent } from 'primereact/fileupload';
import { Toast } from 'primereact/toast';
import { Skeleton } from 'primereact/skeleton';
import { providerServicesApi, categoriesApi, uploadApi } from '../../api/client';
import { formatTND } from '../../utils/format';
import { Category, PriceType, ServicePackage } from '../../types';
import { PRICE_TYPE_OPTIONS, priceLabel } from '../../utils/pricing';
import { t } from '../../i18n';

const locations = [
  { label: t('Tunis'), value: t('Tunis') },
  { label: t('Sousse'), value: t('Sousse') },
  { label: t('Sfax'), value: t('Sfax') },
  { label: t('Monastir'), value: t('Monastir') },
  { label: t('Bizerte'), value: t('Bizerte') },
  { label: t('Nabeul'), value: t('Nabeul') },
  { label: t('Hammamet'), value: t('Hammamet') },
  { label: t('Djerba'), value: t('Djerba') },
];

interface FormData {
  name: string;
  description: string;
  categoryId: string;
  basePrice: number;
  priceType: PriceType;
  durationMinutes: number | null;
  capacityMin: number | null;
  capacityMax: number | null;
  location: string;
  images: { id?: string; url: string; publicId?: string }[];
  packages: ServicePackage[];
}

const REQUIRED = <span className="services-form-required">*</span>;

export default function ProviderServiceForm() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const toast = useRef<Toast>(null);
  const fileUploadRef = useRef<FileUpload>(null);
  const isEdit = !!id;

  const [loading, setLoading] = useState(isEdit);
  const [saving, setSaving] = useState(false);
  const [categories, setCategories] = useState<Category[]>([]);
  const [formData, setFormData] = useState<FormData>({
    name: '',
    description: '',
    categoryId: '',
    basePrice: 0,
    priceType: PriceType.FIXED,
    durationMinutes: null,
    capacityMin: null,
    capacityMax: null,
    location: '',
    images: [],
    packages: [],
  });

  useEffect(() => {
    loadCategories();
    if (isEdit) {
      loadService();
    }
  }, [id]);

  const loadCategories = async () => {
    try {
      const response = await categoriesApi.getAll();
      setCategories(response.data.data.categories || []);
    } catch (error) {
      console.error('Failed to load categories', error);
    }
  };

  const loadService = async () => {
    try {
      const response = await providerServicesApi.getById(id!);
      const service = response.data.data.service;
      setFormData({
        name: service.name || '',
        description: service.description || '',
        categoryId: service.category?.id || '',
        basePrice: Number(service.basePrice) || 0,
        priceType: service.priceType || PriceType.FIXED,
        durationMinutes: service.durationMinutes ?? null,
        capacityMin: service.capacityMin ?? null,
        capacityMax: service.capacityMax ?? null,
        location: service.location || '',
        images: service.images || [],
        packages: service.packages || [],
      });
    } catch (error) {
      console.error('Failed to load service', error);
      toast.current?.show({
        severity: 'error',
        summary: t('Error'),
        detail: t('Failed to load service'),
      });
      navigate('/provider/services');
    } finally {
      setLoading(false);
    }
  };

  const handleChange = (field: string, value: any) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
  };

  const handleImageUpload = async (event: FileUploadHandlerEvent) => {
    const files = event.files;
    try {
      const uploadPromises = files.map((file) => uploadApi.upload(file));
      const responses = await Promise.all(uploadPromises);
      const newImages = responses.map((res) => ({
        url: res.data.data?.url ?? res.data.url,
        publicId: res.data.data?.publicId ?? res.data.publicId,
      }));
      setFormData((prev) => ({
        ...prev,
        images: [...prev.images, ...newImages],
      }));
      toast.current?.show({
        severity: 'success',
        summary: t('Uploaded'),
        detail: t('Images uploaded successfully'),
      });
      fileUploadRef.current?.clear();
    } catch (error) {
      toast.current?.show({
        severity: 'error',
        summary: t('Error'),
        detail: t('Failed to upload images'),
      });
    }
  };

  const handleRemoveImage = (index: number) => {
    setFormData((prev) => ({
      ...prev,
      images: prev.images.filter((_, i) => i !== index),
    }));
  };

  const handleAddPackage = () => {
    setFormData((prev) => ({
      ...prev,
      packages: [
        ...prev.packages,
        { id: `temp-${Date.now()}`, name: '', description: '', price: 0 } as ServicePackage,
      ],
    }));
  };

  const handleUpdatePackage = (index: number, field: string, value: any) => {
    setFormData((prev) => ({
      ...prev,
      packages: prev.packages.map((pkg, i) =>
        i === index ? { ...pkg, [field]: value } : pkg
      ),
    }));
  };

  const handleRemovePackage = (index: number) => {
    setFormData((prev) => ({
      ...prev,
      packages: prev.packages.filter((_, i) => i !== index),
    }));
  };

  const validateForm = () => {
    const priceMissing = formData.priceType !== PriceType.CUSTOM && !formData.basePrice;
    if (!formData.name || !formData.description || !formData.categoryId || priceMissing || !formData.location) {
      toast.current?.show({
        severity: 'warn',
        summary: t('Validation Error'),
        detail: t('Please fill in all required fields'),
      });
      return false;
    }
    return true;
  };

  const handleSubmit = async () => {
    if (!validateForm()) return;

    setSaving(true);
    try {
      const payload = {
        ...formData,
        images: formData.images.map((img) => ({
          url: img.url,
          ...(img.publicId ? { publicId: img.publicId } : {}),
        })),
        packages: formData.packages
          .filter((pkg) => pkg.name && Number(pkg.price) > 0)
          .map((pkg) => ({
            // Existing packages keep their id so bookings that use them stay linked
            ...(pkg.id && !String(pkg.id).startsWith('temp-') ? { id: pkg.id } : {}),
            name: pkg.name,
            description: pkg.description,
            price: Number(pkg.price),
          })),
        basePrice: Number(formData.basePrice) || 0,
      };

      if (isEdit) {
        await providerServicesApi.update(id!, payload);
        toast.current?.show({
          severity: 'success',
          summary: t('Updated'),
          detail: t('Service updated successfully'),
        });
      } else {
        await providerServicesApi.create(payload);
        toast.current?.show({
          severity: 'success',
          summary: t('Created'),
          detail: t('Service created successfully'),
        });
      }

      navigate('/provider/services');
    } catch (error: any) {
      console.error('Service creation error:', error.response?.data || error);
      const message = error.response?.data?.message
        || error.response?.data?.data?.message
        || t('Failed to save service');
      toast.current?.show({
        severity: 'error',
        summary: t('Error'),
        detail: message,
      });
    } finally {
      setSaving(false);
    }
  };

  const completion = useMemo(() => {
    const checks = [
      !!formData.name,
      !!formData.description,
      !!formData.categoryId,
      !!formData.location,
      formData.basePrice > 0 || formData.priceType === PriceType.CUSTOM,
      formData.images.length > 0,
    ];
    const done = checks.filter(Boolean).length;
    return { done, total: checks.length, percent: Math.round((done / checks.length) * 100) };
  }, [formData]);

  if (loading) {
    return (
      <div>
        <Skeleton width="240px" height="2rem" className="mb-4" />
        <div className="grid">
          <div className="col-12 lg:col-8">
            <Skeleton height="600px" borderRadius="12px" />
          </div>
          <div className="col-12 lg:col-4">
            <Skeleton height="400px" borderRadius="12px" />
          </div>
        </div>
      </div>
    );
  }

  const sectionHeader = (icon: string, title: string, subtitle?: string) => (
    <div className="services-form-section-head">
      <div className="services-form-section-icon">
        <i className={icon} />
      </div>
      <div>
        <h3 className="services-form-section-title">{title}</h3>
        {subtitle && <p className="services-form-section-subtitle">{subtitle}</p>}
      </div>
    </div>
  );

  return (
    <div className="services-form-page">
      <Toast ref={toast} />

      <div className="services-form-header">
        <div>
          <button
            type="button"
            className="services-form-back"
            onClick={() => navigate('/provider/services')}
          >
            <i className="pi pi-arrow-left" />
            <span>{t('Back to services')}</span>
          </button>
          <h2 className="services-form-title">
            {isEdit ? t('Edit Service') : t('Create New Service')}
          </h2>
          <p className="services-form-subtitle">
            {isEdit
              ? t('Update your listing details, media, and packages.')
              : t('Fill in the details below to publish a new service to the marketplace.')}
          </p>
        </div>

        <div className="services-form-progress">
          <div className="services-form-progress-label">
            <span>{t('Completion')}</span>
            <strong>{completion.percent}%</strong>
          </div>
          <div className="services-form-progress-bar">
            <div
              className="services-form-progress-fill"
              style={{ width: `${completion.percent}%` }}
            />
          </div>
          <span className="services-form-progress-note">
            {t('{{done}} of {{total}} required fields complete', { done: completion.done, total: completion.total })}
          </span>
        </div>
      </div>

      <div className="grid">
        <div className="col-12 lg:col-8">
          {/* Basic Information */}
          <div className="services-form-card">
            {sectionHeader('pi pi-info-circle', t('Basic Information'), t('Introduce your service to customers.'))}

            <div className="field">
              <label htmlFor="name" className="services-form-label">
                {t('Service Name')} {REQUIRED}
              </label>
              <InputText
                id="name"
                value={formData.name}
                onChange={(e) => handleChange('name', e.target.value)}
                placeholder={t('e.g., Premium Wedding Photography Package')}
                className="w-full"
              />
              <small className="services-form-help">
                {t('Give your service a clear, memorable name.')}
              </small>
            </div>

            <div className="field">
              <label htmlFor="description" className="services-form-label">
                {t('Description')} {REQUIRED}
              </label>
              <InputTextarea
                id="description"
                value={formData.description}
                onChange={(e) => handleChange('description', e.target.value)}
                placeholder={t("Describe what makes your service unique — what's included, your experience, and why couples should book with you...")}
                rows={6}
                className="w-full"
                autoResize
              />
              <small className="services-form-help">
                {t('{{count}} characters — aim for at least 100.', { count: formData.description.length })}
              </small>
            </div>

            <div className="grid">
              <div className="col-12 md:col-6">
                <div className="field">
                  <label htmlFor="category" className="services-form-label">
                    {t('Category')} {REQUIRED}
                  </label>
                  <Dropdown
                    id="category"
                    value={formData.categoryId}
                    onChange={(e) => handleChange('categoryId', e.value)}
                    options={categories.map((c) => ({ label: c.name, value: c.id }))}
                    placeholder={t('Select category')}
                    className="w-full"
                  />
                </div>
              </div>
              <div className="col-12 md:col-6">
                <div className="field">
                  <label htmlFor="location" className="services-form-label">
                    {t('Location')} {REQUIRED}
                  </label>
                  <Dropdown
                    id="location"
                    value={formData.location}
                    onChange={(e) => handleChange('location', e.value)}
                    options={locations}
                    placeholder={t('Select city')}
                    className="w-full"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Pricing */}
          <div className="services-form-card">
            {sectionHeader('pi pi-tag', t('Pricing'), t('Set the base price for your service.'))}
            <div className="field">
              <label htmlFor="priceType" className="services-form-label">{t('How you charge')}</label>
              <Dropdown
                inputId="priceType"
                value={formData.priceType}
                options={PRICE_TYPE_OPTIONS}
                onChange={(e) => handleChange('priceType', e.value)}
                className="w-full"
              />
            </div>
            <div className="field">
              <label htmlFor="basePrice" className="services-form-label">
                {formData.priceType === PriceType.HOURLY
                  ? t('Price per hour (TND)')
                  : formData.priceType === PriceType.DAILY
                    ? t('Price per day (TND)')
                    : formData.priceType === PriceType.CUSTOM
                      ? t('Starting price (TND, optional)')
                      : t('Base Price (TND)')}{' '}
                {formData.priceType !== PriceType.CUSTOM && REQUIRED}
              </label>
              <InputNumber
                id="basePrice"
                value={formData.basePrice}
                onValueChange={(e) => handleChange('basePrice', e.value)}
                mode="currency"
                currency="TND"
                locale="fr-TN"
                className="w-full"
                placeholder="0"
              />
              <small className="services-form-help">
                {t('Couples see:')} <strong>{priceLabel(formData)}</strong>. {t('Add packages below for upgrade options.')}
              </small>
            </div>
            <div className="grid formgrid">
              <div className="col-12 md:col-4 field">
                <label htmlFor="capacityMin" className="services-form-label">{t('Minimum guests')}</label>
                <InputNumber
                  inputId="capacityMin"
                  value={formData.capacityMin}
                  onValueChange={(e) => handleChange('capacityMin', e.value ?? null)}
                  min={1}
                  className="w-full"
                  placeholder={t('No minimum')}
                />
              </div>
              <div className="col-12 md:col-4 field">
                <label htmlFor="capacityMax" className="services-form-label">{t('Maximum guests')}</label>
                <InputNumber
                  inputId="capacityMax"
                  value={formData.capacityMax}
                  onValueChange={(e) => handleChange('capacityMax', e.value ?? null)}
                  min={1}
                  className="w-full"
                  placeholder={t('No maximum')}
                />
              </div>
              <div className="col-12 md:col-4 field">
                <label htmlFor="duration" className="services-form-label">{t('Duration (hours)')}</label>
                <InputNumber
                  inputId="duration"
                  value={formData.durationMinutes != null ? formData.durationMinutes / 60 : null}
                  onValueChange={(e) =>
                    handleChange('durationMinutes', e.value != null ? Math.round(e.value * 60) : null)
                  }
                  min={0.5}
                  max={72}
                  maxFractionDigits={1}
                  className="w-full"
                  placeholder={t('Not set')}
                />
              </div>
            </div>
            <small className="services-form-help">
              {t("Capacity lets couples filter by guest count; leave it empty if it doesn't apply to your service.")}
            </small>
          </div>

          {/* Images */}
          <div className="services-form-card">
            {sectionHeader('pi pi-image', t('Photos'), t('Upload high-quality images that showcase your work.'))}

            {formData.images.length > 0 && (
              <div className="services-form-gallery">
                {formData.images.map((image, index) => (
                  <div key={index} className="services-form-thumb">
                    <img src={image.url} alt={t('Service photo {{n}}', { n: index + 1 })} />
                    {index === 0 && <span className="services-form-thumb-badge">{t('Cover')}</span>}
                    <button
                      type="button"
                      className="services-form-thumb-remove"
                      onClick={() => handleRemoveImage(index)}
                      aria-label={t('Remove image')}
                    >
                      <i className="pi pi-times" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="services-form-dropzone">
              <i className="pi pi-cloud-upload services-form-dropzone-icon" />
              <p className="services-form-dropzone-title">{t('Upload photos')}</p>
              <p className="services-form-dropzone-help">
                {t('PNG or JPG • Max 5 MB per image • Recommended 1200×800px')}
              </p>
              <FileUpload
                ref={fileUploadRef}
                mode="basic"
                accept="image/*"
                multiple
                maxFileSize={5000000}
                customUpload
                uploadHandler={handleImageUpload}
                chooseLabel={t('Choose files')}
                auto
                className="services-form-dropzone-button"
              />
            </div>
          </div>

          {/* Packages */}
          <div className="services-form-card">
            <div className="services-form-section-head services-form-section-head--split">
              <div className="flex align-items-center gap-3">
                <div className="services-form-section-icon">
                  <i className="pi pi-box" />
                </div>
                <div>
                  <h3 className="services-form-section-title">{t('Add-on Packages')}</h3>
                  <p className="services-form-section-subtitle">
                    {t('Optional upgrades customers can choose at checkout.')}
                  </p>
                </div>
              </div>
              <Button
                label={t('Add Package')}
                icon="pi pi-plus"
                className="p-button-outlined p-button-sm"
                onClick={handleAddPackage}
              />
            </div>

            {formData.packages.length === 0 ? (
              <div className="services-form-empty">
                <i className="pi pi-box" />
                <p>{t('No packages added yet.')}</p>
                <span>{t('Give customers upgrade options like premium editing or extra hours.')}</span>
              </div>
            ) : (
              <div className="services-form-packages">
                {formData.packages.map((pkg, index) => (
                  <div key={pkg.id || index} className="services-form-package">
                    <div className="services-form-package-head">
                      <span className="services-form-package-num">{t('Package')} {index + 1}</span>
                      <button
                        type="button"
                        className="services-form-package-remove"
                        onClick={() => handleRemovePackage(index)}
                        aria-label={t('Remove package')}
                      >
                        <i className="pi pi-trash" />
                      </button>
                    </div>
                    <div className="grid">
                      <div className="col-12 md:col-7">
                        <div className="field">
                          <label htmlFor={`package-name-${index}`} className="services-form-label">{t('Package Name')}</label>
                          <InputText id={`package-name-${index}`}
                            value={pkg.name}
                            onChange={(e) => handleUpdatePackage(index, 'name', e.target.value)}
                            placeholder={t('e.g., Premium Package')}
                            className="w-full"
                          />
                        </div>
                      </div>
                      <div className="col-12 md:col-5">
                        <div className="field">
                          <label htmlFor={`package-price-${index}`} className="services-form-label">{t('Price (TND)')}</label>
                          <InputNumber inputId={`package-price-${index}`}
                            value={pkg.price}
                            onValueChange={(e) => handleUpdatePackage(index, 'price', e.value)}
                            mode="currency"
                            currency="TND"
                            locale="fr-TN"
                            className="w-full"
                          />
                        </div>
                      </div>
                      <div className="col-12">
                        <div className="field">
                          <label htmlFor={`package-description-${index}`} className="services-form-label">{t('Description')}</label>
                          <InputTextarea id={`package-description-${index}`}
                            value={pkg.description}
                            onChange={(e) => handleUpdatePackage(index, 'description', e.target.value)}
                            placeholder={t("What's included in this package?")}
                            rows={2}
                            className="w-full"
                            autoResize
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Preview */}
        <div className="col-12 lg:col-4">
          <div className="services-form-preview">
            <div className="services-form-preview-header">
              <i className="pi pi-eye" />
              <span>{t('Live preview')}</span>
            </div>

            <div className="services-form-preview-card">
              <div
                className="services-form-preview-image"
                style={{
                  backgroundImage: formData.images[0]?.url
                    ? `url(${formData.images[0].url})`
                    : undefined,
                }}
              >
                {!formData.images[0] && (
                  <div className="services-form-preview-image-empty">
                    <i className="pi pi-image" />
                    <span>{t('Image goes here')}</span>
                  </div>
                )}
              </div>
              <div className="services-form-preview-body">
                {formData.categoryId && (
                  <span className="services-form-preview-chip">
                    {categories.find((c) => c.id === formData.categoryId)?.name}
                  </span>
                )}
                <h4>{formData.name || t('Your service name')}</h4>
                {formData.location && (
                  <div className="services-form-preview-location">
                    <i className="pi pi-map-marker" />
                    <span>{formData.location}</span>
                  </div>
                )}
                <p className="services-form-preview-desc">
                  {formData.description || 'A short description of your service will appear here.'}
                </p>
                <div className="services-form-preview-price">
                  <span>{t('Starting at')}</span>
                  <strong>
                    {formData.basePrice > 0 ? formatTND(formData.basePrice) : '—'}
                  </strong>
                </div>
              </div>
            </div>

            <div className="services-form-preview-actions">
              <Button
                label={isEdit ? t('Update Service') : t('Publish Service')}
                icon="pi pi-check"
                className="w-full"
                onClick={handleSubmit}
                loading={saving}
              />
              <Button
                label={t('Cancel')}
                className="w-full p-button-outlined mt-2"
                onClick={() => navigate('/provider/services')}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
