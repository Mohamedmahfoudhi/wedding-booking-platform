import { Link } from 'react-router-dom';
import { t } from '../../i18n';

const CONTACT_EMAIL = 'contact@weddingbook.tn';

const TITLES = {
  terms: 'Terms of Service',
  privacy: 'Privacy Policy',
} as const;

/**
 * Placeholder until the legal texts are written. Keeps the links from the
 * registration and booking screens from dead-ending on the home page.
 */
export default function LegalPage({ kind }: { kind: keyof typeof TITLES }) {
  return (
    <div className="container py-6" style={{ maxWidth: 760 }}>
      <h1 className="text-3xl font-bold mb-3">{t(TITLES[kind])}</h1>
      <p className="text-color-secondary line-height-3">
        {t(
          kind === 'terms'
            ? 'Our terms of service are being finalized and will be published here. For any question in the meantime, contact us at'
            : 'Our privacy policy is being finalized and will be published here. For any question in the meantime, contact us at',
        )}{' '}
        <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.
      </p>
      <Link to="/">{t('Back to home')}</Link>
    </div>
  );
}
