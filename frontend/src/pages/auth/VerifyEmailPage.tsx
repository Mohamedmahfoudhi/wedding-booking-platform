import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Button } from 'primereact/button';
import { authApi } from '../../api/client';
import { useBrandTheme } from '../../hooks/useBrandTheme';
import { apiErrorMessage } from '../../utils/bookingStatus';
import { t } from '../../i18n';

type State = 'checking' | 'verified' | 'failed';

/** Landing page for the "Confirm my email" link sent at sign-up. */
export default function VerifyEmailPage() {
  useBrandTheme();
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token');
  const [state, setState] = useState<State>(token ? 'checking' : 'failed');
  const [message, setMessage] = useState(token ? '' : t('This link is incomplete.'));
  const started = useRef(false);

  useEffect(() => {
    // Tokens are single-use: verify once even under React strict mode.
    if (!token || started.current) return;
    started.current = true;
    authApi
      .verifyEmail(token)
      .then(() => setState('verified'))
      .catch((error) => {
        setState('failed');
        setMessage(apiErrorMessage(error, 'This link is invalid or has already been used.'));
      });
  }, [token]);

  return (
    <div className="min-h-screen flex align-items-center justify-content-center surface-ground p-3">
      <div className="surface-card border-round-xl shadow-2 p-5 text-center" style={{ maxWidth: 440, width: '100%' }}>
        {state === 'checking' && (
          <>
            <i className="pi pi-spin pi-spinner text-4xl text-primary mb-3" aria-hidden="true" />
            <h1 className="text-2xl m-0">{t('Confirming your email…')}</h1>
          </>
        )}
        {state === 'verified' && (
          <>
            <i className="pi pi-check-circle text-5xl text-green-500 mb-3" aria-hidden="true" />
            <h1 className="text-2xl mt-0 mb-2">{t('Email confirmed')}</h1>
            <p className="text-color-secondary mb-4">{t("Thank you. You'll receive your booking updates at this address.")}</p>
            <Link to="/">
              <Button label={t('Continue to WeddingBook')} />
            </Link>
          </>
        )}
        {state === 'failed' && (
          <>
            <i className="pi pi-times-circle text-5xl text-orange-500 mb-3" aria-hidden="true" />
            <h1 className="text-2xl mt-0 mb-2">{t("We couldn't confirm your email")}</h1>
            <p className="text-color-secondary mb-4">{message}</p>
            <Link to="/">
              <Button label={t('Back to home')} className="p-button-outlined" />
            </Link>
          </>
        )}
      </div>
    </div>
  );
}
