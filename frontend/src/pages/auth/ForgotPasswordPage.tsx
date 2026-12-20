import { useState, useRef } from 'react';
import { Link } from 'react-router-dom';
import { InputText } from 'primereact/inputtext';
import { Button } from 'primereact/button';
import { Card } from 'primereact/card';
import { Toast } from 'primereact/toast';
import { useBrandTheme } from '../../hooks/useBrandTheme';
import { authApi } from '../../api/client';
import { t } from '../../i18n';

export default function ForgotPasswordPage() {
  useBrandTheme();
  const toast = useRef<Toast>(null);
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!email) {
      toast.current?.show({
        severity: 'warn',
        summary: t('Validation Error'),
        detail: t('Please enter your email address'),
      });
      return;
    }

    setLoading(true);
    try {
      await authApi.forgotPassword(email);
      setSent(true);
      toast.current?.show({
        severity: 'success',
        summary: t('Email Sent'),
        detail: t('Check your inbox for password reset instructions'),
      });
    } catch (error: any) {
      toast.current?.show({
        severity: 'error',
        summary: t('Request Failed'),
        detail: error.response?.data?.message || t('Please try again'),
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex align-items-center justify-content-center min-h-screen surface-ground px-4">
      <Toast ref={toast} />

      <Card className="w-full max-w-25rem">
        <div className="text-center mb-5">
          <Link to="/" className="no-underline">
            <div className="flex align-items-center justify-content-center gap-2 mb-3">
              <i className="pi pi-heart-fill text-primary text-3xl" />
              <span className="text-2xl font-bold text-primary">{t('WeddingBook')}</span>
            </div>
          </Link>
          <h2 className="text-2xl font-bold mb-2">{t('Forgot Password?')}</h2>
          <p className="text-color-secondary">
            {t("Enter your email and we'll send you instructions to reset your password")}
          </p>
        </div>

        {sent ? (
          <div className="text-center">
            <div className="w-4rem h-4rem border-circle bg-green-100 flex align-items-center justify-content-center mx-auto mb-4">
              <i className="pi pi-check text-2xl text-green-600" />
            </div>
            <h3 className="mb-3">{t('Check Your Email')}</h3>
            <p className="text-color-secondary mb-4">
              {t("We've sent password reset instructions to")} <strong>{email}</strong>
            </p>
            <p className="text-sm text-color-secondary mb-4">
              {t("Didn't receive the email? Check your spam folder or")}{' '}
              <button
                className="p-link text-primary"
                onClick={() => setSent(false)}
              >
                {t('try again')}
              </button>
            </p>
            <Link to="/login">
              <Button
                label={t('Back to Login')}
                icon="pi pi-arrow-left"
                className="p-button-outlined"
              />
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit}>
            <div className="field mb-4">
              <label htmlFor="email" className="block font-medium mb-2">
                {t('Email Address')}
              </label>
              <InputText
                id="email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={t('Enter your email')}
                className="w-full"
                autoComplete="email"
              />
            </div>

            <Button
              type="submit"
              label={t('Send Reset Link')}
              icon="pi pi-envelope"
              className="w-full mb-4"
              loading={loading}
            />

            <div className="text-center">
              <Link to="/login" className="text-primary no-underline">
                <i className="pi pi-arrow-left mr-2" />
                {t('Back to Login')}
              </Link>
            </div>
          </form>
        )}
      </Card>
    </div>
  );
}
