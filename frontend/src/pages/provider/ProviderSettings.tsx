import { useState, useEffect, useRef } from 'react';
import { Card } from 'primereact/card';
import { InputText } from 'primereact/inputtext';
import { InputNumber } from 'primereact/inputnumber';
import { Dropdown } from 'primereact/dropdown';
import { GOVERNORATES } from '../../utils/places';
import {
  CANCELLATION_POLICY_OPTIONS,
  CancellationPolicy,
  cancellationPolicy,
} from '../../utils/policies';
import { InputTextarea } from 'primereact/inputtextarea';
import { Button } from 'primereact/button';
import { FileUpload, FileUploadHandlerEvent } from 'primereact/fileupload';
import { Toast } from 'primereact/toast';
import { TabView, TabPanel } from 'primereact/tabview';
import { Password } from 'primereact/password';
import { Divider } from 'primereact/divider';
import { Skeleton } from 'primereact/skeleton';
import { Tag } from 'primereact/tag';
import { useAppSelector, useAppDispatch } from '../../store/hooks';
import { providersApi, usersApi, uploadApi, providerStripeApi } from '../../api/client';
import { loadUser } from '../../store/slices/authSlice';
import { t } from '../../i18n';

interface ProfileData {
  businessName: string;
  description: string;
  phone: string;
  website: string;
  address: string;
  city: string;
  logo: string;
  coverImage: string;
  governorate: string;
  instagram: string;
  facebook: string;
  maxEventsPerDay: number | null;
  cancellationPolicy: CancellationPolicy;
}

interface AccountData {
  firstName: string;
  lastName: string;
  email: string;
}

export default function ProviderSettings() {
  const toast = useRef<Toast>(null);
  const dispatch = useAppDispatch();
  const { user } = useAppSelector((state) => state.auth);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [stripeStatus, setStripeStatus] = useState<'connected' | 'pending' | 'not_connected'>('not_connected');
  const [stripeLoading, setStripeLoading] = useState(false);

  const [profileData, setProfileData] = useState<ProfileData>({
    businessName: '',
    description: '',
    phone: '',
    website: '',
    address: '',
    city: '',
    logo: '',
    coverImage: '',
    governorate: '',
    instagram: '',
    facebook: '',
    maxEventsPerDay: null,
    cancellationPolicy: 'moderate',
  });

  const [accountData, setAccountData] = useState<AccountData>({
    firstName: '',
    lastName: '',
    email: '',
  });

  const [passwordData, setPasswordData] = useState({
    currentPassword: '',
    newPassword: '',
    confirmPassword: '',
  });

  useEffect(() => {
    loadSettings();
  }, []);

  const loadSettings = async () => {
    try {
      const [profileRes, stripeRes] = await Promise.all([
        providersApi.getProfile(),
        providerStripeApi
          .getStatus()
          .catch(() => ({ data: { data: { status: 'not_connected' } } }) as any),
      ]);

      const profile = profileRes.data.data?.profile || profileRes.data.data || {};
      setProfileData({
        businessName: profile.businessName || '',
        description: profile.description || '',
        phone: profile.phone || '',
        website: profile.website || '',
        address: profile.address || '',
        city: profile.city || '',
        logo: profile.logo || '',
        coverImage: profile.coverImage || '',
        governorate: profile.governorate || '',
        instagram: profile.instagram || '',
        facebook: profile.facebook || '',
        maxEventsPerDay: profile.maxEventsPerDay ?? null,
        cancellationPolicy: (profile.cancellationPolicy as CancellationPolicy) || 'moderate',
      });

      setAccountData({
        firstName: user?.firstName || '',
        lastName: user?.lastName || '',
        email: user?.email || '',
      });

      setStripeStatus(stripeRes.data.data?.status || 'not_connected');
    } catch (error) {
      console.error('Failed to load settings', error);
    } finally {
      setLoading(false);
    }
  };

  const handleProfileChange = (field: string, value: string) => {
    setProfileData((prev) => ({ ...prev, [field]: value }));
  };

  const handleAccountChange = (field: string, value: string) => {
    setAccountData((prev) => ({ ...prev, [field]: value }));
  };

  const handleLogoUpload = async (event: FileUploadHandlerEvent) => {
    try {
      const response = await uploadApi.upload(event.files[0]);
      setProfileData((prev) => ({
        ...prev,
        logo: response.data.data?.url ?? response.data.url,
      }));
      toast.current?.show({
        severity: 'success',
        summary: t('Uploaded'),
        detail: t('Logo uploaded successfully'),
      });
    } catch (error) {
      toast.current?.show({
        severity: 'error',
        summary: t('Error'),
        detail: t('Failed to upload logo'),
      });
    }
  };

  const handleSaveProfile = async () => {
    setSaving(true);
    try {
      await providersApi.updateProfile({ ...profileData });
      toast.current?.show({
        severity: 'success',
        summary: t('Saved'),
        detail: t('Profile updated successfully'),
      });
    } catch (error: any) {
      toast.current?.show({
        severity: 'error',
        summary: t('Error'),
        detail: error.response?.data?.message || t('Failed to save profile'),
      });
    } finally {
      setSaving(false);
    }
  };

  const handleSaveAccount = async () => {
    setSaving(true);
    try {
      await usersApi.updateProfile({ ...accountData });
      dispatch(loadUser());
      toast.current?.show({
        severity: 'success',
        summary: t('Saved'),
        detail: t('Account updated successfully'),
      });
    } catch (error: any) {
      toast.current?.show({
        severity: 'error',
        summary: t('Error'),
        detail: error.response?.data?.message || t('Failed to save account'),
      });
    } finally {
      setSaving(false);
    }
  };

  const handleChangePassword = async () => {
    if (passwordData.newPassword !== passwordData.confirmPassword) {
      toast.current?.show({
        severity: 'warn',
        summary: t('Warning'),
        detail: t('Passwords do not match'),
      });
      return;
    }

    if (passwordData.newPassword.length < 8) {
      toast.current?.show({
        severity: 'warn',
        summary: t('Warning'),
        detail: t('Password must be at least 8 characters'),
      });
      return;
    }

    setSaving(true);
    try {
      await usersApi.changePassword({
        currentPassword: passwordData.currentPassword,
        newPassword: passwordData.newPassword,
      });
      setPasswordData({ currentPassword: '', newPassword: '', confirmPassword: '' });
      toast.current?.show({
        severity: 'success',
        summary: t('Success'),
        detail: t('Password changed successfully'),
      });
    } catch (error: any) {
      toast.current?.show({
        severity: 'error',
        summary: t('Error'),
        detail: error.response?.data?.message || t('Failed to change password'),
      });
    } finally {
      setSaving(false);
    }
  };

  const handleConnectStripe = async () => {
    setStripeLoading(true);
    try {
      const response = await providerStripeApi.startOnboarding();
      const url =
        response.data.data?.url || response.data.url;
      if (url) window.location.href = url;
    } catch (error) {
      toast.current?.show({
        severity: 'error',
        summary: t('Error'),
        detail: t('Failed to connect Stripe'),
      });
      setStripeLoading(false);
    }
  };

  if (loading) {
    return (
      <div>
        <Skeleton width="180px" height="1.75rem" className="mb-4" />
        <Skeleton height="420px" style={{ borderRadius: 14 }} />
      </div>
    );
  }

  return (
    <div>
      <Toast ref={toast} />

      <h2 className="text-2xl font-bold mb-4">{t('Settings')}</h2>

      <div className="dashboard-panel">
      <TabView>
        <TabPanel header={t('Business Profile')}>
          <Card>
            <div className="grid">
              <div className="col-12 md:col-4 text-center">
                <div className="mb-4">
                  {profileData.logo ? (
                    <img
                      src={profileData.logo}
                      alt={t('Business Logo')}
                      className="border-circle"
                      style={{ width: '150px', height: '150px', objectFit: 'cover' }}
                    />
                  ) : (
                    <div
                      className="w-10rem h-10rem border-circle bg-primary flex align-items-center justify-content-center mx-auto"
                    >
                      <span className="text-5xl text-white font-bold">
                        {profileData.businessName?.charAt(0) || 'B'}
                      </span>
                    </div>
                  )}
                </div>
                <FileUpload
                  mode="basic"
                  accept="image/*"
                  maxFileSize={2000000}
                  customUpload
                  uploadHandler={handleLogoUpload}
                  chooseLabel={t('Upload Logo')}
                  auto
                />

                <p className="font-medium mt-4 mb-2">{t('Cover photo')}</p>
                {profileData.coverImage ? (
                  <img
                    src={profileData.coverImage}
                    alt={t('Profile cover')}
                    className="w-full border-round mb-2"
                    style={{ aspectRatio: '3 / 1', objectFit: 'cover' }}
                  />
                ) : (
                  <p className="text-sm text-color-secondary mt-0">
                    {t('A wide photo of your work, shown at the top of your public profile.')}
                  </p>
                )}
                <FileUpload
                  mode="basic"
                  accept="image/*"
                  maxFileSize={4000000}
                  customUpload
                  uploadHandler={async (event: FileUploadHandlerEvent) => {
                    try {
                      const response = await uploadApi.upload(event.files[0]);
                      setProfileData((prev) => ({ ...prev, coverImage: response.data.data?.url ?? response.data.url }));
                      toast.current?.show({ severity: 'success', summary: t('Cover uploaded'), detail: t('Save your profile to publish it.') });
                    } catch {
                      toast.current?.show({ severity: 'error', summary: t('Error'), detail: t('Failed to upload the cover photo') });
                    }
                  }}
                  chooseLabel={profileData.coverImage ? t('Change cover') : t('Upload cover')}
                  auto
                />
              </div>

              <div className="col-12 md:col-8">
                <div className="field mb-4">
                  <label htmlFor="business-name" className="block font-medium mb-2">{t('Business Name')}</label>
                  <InputText id="business-name"
                    value={profileData.businessName}
                    onChange={(e) => handleProfileChange('businessName', e.target.value)}
                    className="w-full"
                  />
                </div>

                <div className="field mb-4">
                  <label htmlFor="description" className="block font-medium mb-2">{t('Description')}</label>
                  <InputTextarea id="description"
                    value={profileData.description}
                    onChange={(e) => handleProfileChange('description', e.target.value)}
                    rows={4}
                    className="w-full"
                  />
                </div>

                <div className="grid">
                  <div className="col-12 md:col-6">
                    <div className="field mb-4">
                      <label htmlFor="phone" className="block font-medium mb-2">{t('Phone')}</label>
                      <InputText id="phone"
                        value={profileData.phone}
                        onChange={(e) => handleProfileChange('phone', e.target.value)}
                        className="w-full"
                      />
                    </div>
                  </div>
                  <div className="col-12 md:col-6">
                    <div className="field mb-4">
                      <label htmlFor="website" className="block font-medium mb-2">{t('Website')}</label>
                      <InputText id="website"
                        value={profileData.website}
                        onChange={(e) => handleProfileChange('website', e.target.value)}
                        className="w-full"
                        placeholder="https://"
                      />
                    </div>
                  </div>
                </div>

                <div className="field mb-4">
                  <label htmlFor="address" className="block font-medium mb-2">{t('Address')}</label>
                  <InputText id="address"
                    value={profileData.address}
                    onChange={(e) => handleProfileChange('address', e.target.value)}
                    className="w-full"
                  />
                </div>

                <div className="field mb-4">
                  <label htmlFor="city" className="block font-medium mb-2">{t('City')}</label>
                  <InputText id="city"
                    value={profileData.city}
                    onChange={(e) => handleProfileChange('city', e.target.value)}
                    className="w-full"
                  />
                </div>

                <div className="field mb-4">
                  <label htmlFor="governorate" className="block font-medium mb-2">{t('Governorate')}</label>
                  <Dropdown
                    inputId="governorate"
                    value={profileData.governorate}
                    options={GOVERNORATES}
                    onChange={(e) => setProfileData((prev) => ({ ...prev, governorate: e.value }))}
                    placeholder={t('Choose a governorate')}
                    filter
                    showClear
                    className="w-full"
                  />
                </div>

                <div className="grid">
                  <div className="col-12 md:col-6 field mb-4">
                    <label htmlFor="instagram" className="block font-medium mb-2">{t('Instagram')}</label>
                    <InputText
                      id="instagram"
                      value={profileData.instagram}
                      onChange={(e) => setProfileData((prev) => ({ ...prev, instagram: e.target.value }))}
                      placeholder={t('@yourstudio')}
                      className="w-full"
                    />
                  </div>
                  <div className="col-12 md:col-6 field mb-4">
                    <label htmlFor="facebook" className="block font-medium mb-2">{t('Facebook')}</label>
                    <InputText
                      id="facebook"
                      value={profileData.facebook}
                      onChange={(e) => setProfileData((prev) => ({ ...prev, facebook: e.target.value }))}
                      placeholder={t('facebook.com/yourpage')}
                      className="w-full"
                    />
                  </div>
                </div>

                <div className="field mb-4">
                  <label htmlFor="max-events" className="block font-medium mb-2">
                    {t('Maximum events per day')}
                  </label>
                  <InputNumber
                    inputId="max-events"
                    value={profileData.maxEventsPerDay}
                    onValueChange={(e) =>
                      setProfileData((prev) => ({ ...prev, maxEventsPerDay: e.value ?? null }))
                    }
                    min={1}
                    max={50}
                    showButtons
                    placeholder={t('No limit')}
                    className="w-full md:w-12rem"
                    aria-describedby="max-events-help"
                  />
                  <small id="max-events-help" className="block text-color-secondary mt-1">
                    {t('Across all your services. A venue or a photographer working alone usually takes 1 event a day. Once a day is full it is closed to new requests, and other pending requests for that day are declined automatically.')}
                  </small>
                </div>

                <div className="field mb-4">
                  <label htmlFor="cancel-policy" className="block font-medium mb-2">
                    {t('Cancellation policy')}
                  </label>
                  <Dropdown
                    inputId="cancel-policy"
                    value={profileData.cancellationPolicy}
                    options={CANCELLATION_POLICY_OPTIONS}
                    onChange={(e) => setProfileData((prev) => ({ ...prev, cancellationPolicy: e.value }))}
                    className="w-full md:w-16rem"
                    aria-describedby="cancel-policy-help"
                  />
                  <small id="cancel-policy-help" className="block text-color-secondary mt-1">
                    {cancellationPolicy(profileData.cancellationPolicy).summary} {t('Couples see this before they book.')}
                  </small>
                </div>

                <Button
                  label={t('Save Profile')}
                  icon="pi pi-check"
                  onClick={handleSaveProfile}
                  loading={saving}
                />
              </div>
            </div>
          </Card>
        </TabPanel>

        <TabPanel header={t('Account')}>
          <Card>
            <div className="grid">
              <div className="col-12 md:col-6">
                <div className="field mb-4">
                  <label htmlFor="first-name" className="block font-medium mb-2">{t('First Name')}</label>
                  <InputText id="first-name"
                    value={accountData.firstName}
                    onChange={(e) => handleAccountChange('firstName', e.target.value)}
                    className="w-full"
                  />
                </div>
              </div>
              <div className="col-12 md:col-6">
                <div className="field mb-4">
                  <label htmlFor="last-name" className="block font-medium mb-2">{t('Last Name')}</label>
                  <InputText id="last-name"
                    value={accountData.lastName}
                    onChange={(e) => handleAccountChange('lastName', e.target.value)}
                    className="w-full"
                  />
                </div>
              </div>
            </div>

            <div className="field mb-4">
              <label htmlFor="email" className="block font-medium mb-2">{t('Email')}</label>
              <InputText id="email"
                value={accountData.email}
                onChange={(e) => handleAccountChange('email', e.target.value)}
                className="w-full"
                type="email"
              />
            </div>

            <Button
              label={t('Save Account')}
              icon="pi pi-check"
              onClick={handleSaveAccount}
              loading={saving}
            />

            <Divider />

            <h3>{t('Change Password')}</h3>
            <div className="grid">
              <div className="col-12 md:col-4">
                <div className="field mb-4">
                  <label htmlFor="current-password" className="block font-medium mb-2">{t('Current Password')}</label>
                  <Password inputId="current-password"
                    value={passwordData.currentPassword}
                    onChange={(e) => setPasswordData((prev) => ({ ...prev, currentPassword: e.target.value }))}
                    className="w-full"
                    inputClassName="w-full"
                    toggleMask
                    feedback={false}
                  />
                </div>
              </div>
              <div className="col-12 md:col-4">
                <div className="field mb-4">
                  <label htmlFor="new-password" className="block font-medium mb-2">{t('New Password')}</label>
                  <Password inputId="new-password"
                    value={passwordData.newPassword}
                    onChange={(e) => setPasswordData((prev) => ({ ...prev, newPassword: e.target.value }))}
                    className="w-full"
                    inputClassName="w-full"
                    toggleMask
                  />
                </div>
              </div>
              <div className="col-12 md:col-4">
                <div className="field mb-4">
                  <label htmlFor="confirm-password" className="block font-medium mb-2">{t('Confirm Password')}</label>
                  <Password inputId="confirm-password"
                    value={passwordData.confirmPassword}
                    onChange={(e) => setPasswordData((prev) => ({ ...prev, confirmPassword: e.target.value }))}
                    className="w-full"
                    inputClassName="w-full"
                    toggleMask
                    feedback={false}
                  />
                </div>
              </div>
            </div>
            <Button
              label={t('Change Password')}
              icon="pi pi-lock"
              onClick={handleChangePassword}
              loading={saving}
              disabled={!passwordData.currentPassword || !passwordData.newPassword}
            />
          </Card>
        </TabPanel>

        <TabPanel header={t('Payments')}>
          <Card>
            <h3 className="mt-0 mb-4">{t('Stripe Connect')}</h3>
            <p className="text-color-secondary mb-4">
              {t('Connect your Stripe account to receive payments from customers.')}
            </p>

            <div className="surface-ground p-4 border-round mb-4">
              <div className="flex align-items-center justify-content-between">
                <div className="flex align-items-center gap-3">
                  <i className="pi pi-credit-card text-2xl text-color-secondary" />
                  <div>
                    <p className="font-medium m-0">{t('Stripe Account')}</p>
                    <p className="text-sm text-color-secondary m-0">
                      {stripeStatus === 'connected'
                        ? t('Your account is connected')
                        : stripeStatus === 'pending'
                        ? t('Verification in progress')
                        : t('Not connected')}
                    </p>
                  </div>
                </div>
                <Tag
                  value={stripeStatus === 'connected' ? t('Connected') : stripeStatus === 'pending' ? t('Pending') : t('Not Connected')}
                  severity={stripeStatus === 'connected' ? 'success' : stripeStatus === 'pending' ? 'warning' : 'danger'}
                />
              </div>
            </div>

            {stripeStatus !== 'connected' && (
              <Button
                label={stripeStatus === 'pending' ? t('Complete Setup') : t('Connect Stripe')}
                icon="pi pi-external-link"
                onClick={handleConnectStripe}
                loading={stripeLoading}
              />
            )}

            {stripeStatus === 'connected' && (
              <Button
                label={t('Open Stripe Dashboard')}
                icon="pi pi-external-link"
                className="p-button-outlined"
                onClick={() => window.open('https://dashboard.stripe.com', '_blank')}
              />
            )}
          </Card>
        </TabPanel>
      </TabView>
      </div>
    </div>
  );
}
