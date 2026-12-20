import { useRef, useState } from 'react';
import { InputText } from 'primereact/inputtext';
import { Password } from 'primereact/password';
import { Button } from 'primereact/button';
import { Tag } from 'primereact/tag';
import { Toast } from 'primereact/toast';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import { loadUser } from '../../store/slices/authSlice';
import { authApi, usersApi } from '../../api/client';
import { apiErrorMessage } from '../../utils/bookingStatus';
import { t } from '../../i18n';

/** A couple's own account: name, phone (shared with providers they book), email, password. */
export default function ClientSettings() {
  const toast = useRef<Toast>(null);
  const dispatch = useAppDispatch();
  const { user } = useAppSelector((state) => state.auth);
  const [profile, setProfile] = useState({
    firstName: user?.firstName ?? '',
    lastName: user?.lastName ?? '',
    phone: user?.phone ?? '',
  });
  const [passwords, setPasswords] = useState({ currentPassword: '', newPassword: '', confirm: '' });
  const [savingProfile, setSavingProfile] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [resent, setResent] = useState(false);

  const notify = (severity: 'success' | 'error' | 'warn', summary: string, detail?: string) =>
    toast.current?.show({ severity, summary, detail });

  const saveProfile = async () => {
    if (!profile.firstName.trim()) {
      notify('warn', t('First name required'));
      return;
    }
    setSavingProfile(true);
    try {
      await usersApi.updateProfile({
        firstName: profile.firstName.trim(),
        lastName: profile.lastName.trim(),
        phone: profile.phone.trim() || undefined,
      });
      dispatch(loadUser());
      notify('success', t('Profile saved'));
    } catch (error) {
      notify('error', t('Error'), apiErrorMessage(error, 'Could not save your profile'));
    } finally {
      setSavingProfile(false);
    }
  };

  const savePassword = async () => {
    if (passwords.newPassword.length < 8) {
      notify('warn', t('Password too short'), t('Use at least 8 characters.'));
      return;
    }
    if (passwords.newPassword !== passwords.confirm) {
      notify('warn', t("Passwords don't match"));
      return;
    }
    setSavingPassword(true);
    try {
      await usersApi.changePassword({
        currentPassword: passwords.currentPassword,
        newPassword: passwords.newPassword,
      });
      setPasswords({ currentPassword: '', newPassword: '', confirm: '' });
      notify('success', t('Password changed'));
    } catch (error) {
      notify('error', t('Error'), apiErrorMessage(error, 'Could not change your password'));
    } finally {
      setSavingPassword(false);
    }
  };

  const resend = async () => {
    try {
      await authApi.resendVerification();
      setResent(true);
      notify('success', t('Email sent'), t('Check {{email}} for the confirmation link.', { email: user?.email }));
    } catch (error) {
      notify('error', t('Error'), apiErrorMessage(error, 'Could not send the email'));
    }
  };

  return (
    <div className="surface-ground min-h-screen">
      <Toast ref={toast} />
      <div className="dashboard-hero dashboard-hero--compact">
        <div className="container">
          <p className="dashboard-hero-greeting">{t('Account')}</p>
          <h1 className="dashboard-hero-title">{t('Settings')}</h1>
        </div>
      </div>

      <div className="container py-4 dashboard-content" style={{ maxWidth: 720 }}>
        <section className="dashboard-panel mb-3" aria-labelledby="profile-title">
          <h2 id="profile-title" className="dashboard-panel-title mt-0">{t('Profile')}</h2>
          <div className="grid formgrid">
            <div className="col-12 md:col-6 field">
              <label htmlFor="first-name" className="services-form-label">{t('First name')}</label>
              <InputText
                id="first-name"
                value={profile.firstName}
                onChange={(e) => setProfile((p) => ({ ...p, firstName: e.target.value }))}
                className="w-full"
                autoComplete="given-name"
              />
            </div>
            <div className="col-12 md:col-6 field">
              <label htmlFor="last-name" className="services-form-label">{t('Last name')}</label>
              <InputText
                id="last-name"
                value={profile.lastName}
                onChange={(e) => setProfile((p) => ({ ...p, lastName: e.target.value }))}
                className="w-full"
                autoComplete="family-name"
              />
            </div>
            <div className="col-12 md:col-6 field">
              <label htmlFor="phone" className="services-form-label">{t('Phone')}</label>
              <InputText
                id="phone"
                value={profile.phone}
                onChange={(e) => setProfile((p) => ({ ...p, phone: e.target.value }))}
                className="w-full"
                placeholder="+216 …"
                autoComplete="tel"
                aria-describedby="phone-help"
              />
              <small id="phone-help" className="text-color-secondary">
                {t('Shared with the providers you book, so they can reach you.')}
              </small>
            </div>
          </div>
          <Button label={t('Save profile')} icon="pi pi-check" onClick={saveProfile} loading={savingProfile} />
        </section>

        <section className="dashboard-panel mb-3" aria-labelledby="email-title">
          <h2 id="email-title" className="dashboard-panel-title mt-0">{t('Email')}</h2>
          <div className="flex flex-wrap align-items-center gap-2">
            <span>{user?.email}</span>
            {user?.isVerified ? (
              <Tag value="Confirmed" severity="success" />
            ) : (
              <>
                <Tag value="Not confirmed" severity="warning" />
                <Button
                  label={resent ? t('Sent') : t('Resend confirmation email')}
                  className="p-button-text p-button-sm"
                  onClick={resend}
                  disabled={resent}
                />
              </>
            )}
          </div>
        </section>

        <section className="dashboard-panel" aria-labelledby="password-title">
          <h2 id="password-title" className="dashboard-panel-title mt-0">{t('Password')}</h2>
          <div className="grid formgrid">
            <div className="col-12 field">
              <label htmlFor="current-password" className="services-form-label">{t('Current password')}</label>
              <Password
                inputId="current-password"
                value={passwords.currentPassword}
                onChange={(e) => setPasswords((p) => ({ ...p, currentPassword: e.target.value }))}
                feedback={false}
                toggleMask
                className="w-full"
                inputClassName="w-full"
                autoComplete="current-password"
              />
            </div>
            <div className="col-12 md:col-6 field">
              <label htmlFor="new-password" className="services-form-label">{t('New password')}</label>
              <Password
                inputId="new-password"
                value={passwords.newPassword}
                onChange={(e) => setPasswords((p) => ({ ...p, newPassword: e.target.value }))}
                toggleMask
                className="w-full"
                inputClassName="w-full"
                autoComplete="new-password"
              />
            </div>
            <div className="col-12 md:col-6 field">
              <label htmlFor="confirm-password" className="services-form-label">{t('Repeat new password')}</label>
              <Password
                inputId="confirm-password"
                value={passwords.confirm}
                onChange={(e) => setPasswords((p) => ({ ...p, confirm: e.target.value }))}
                feedback={false}
                toggleMask
                className="w-full"
                inputClassName="w-full"
                autoComplete="new-password"
              />
            </div>
          </div>
          <Button
            label={t('Change password')}
            icon="pi pi-lock"
            onClick={savePassword}
            loading={savingPassword}
            disabled={!passwords.currentPassword || !passwords.newPassword}
          />
        </section>
      </div>
    </div>
  );
}
