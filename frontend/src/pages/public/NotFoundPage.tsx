import { Link } from 'react-router-dom';
import { Button } from 'primereact/button';
import { t } from '../../i18n';

export default function NotFoundPage() {
  return (
    <div className="container py-8 text-center">
      <div className="dashboard-empty-icon mx-auto mb-3" aria-hidden="true">
        <i className="pi pi-compass" />
      </div>
      <h1 className="text-3xl font-bold mb-2">{t('Page not found')}</h1>
      <p className="text-color-secondary mb-4">
        {t("This page doesn't exist or is no longer available.")}
      </p>
      <div className="flex flex-wrap justify-content-center gap-2">
        <Link to="/search">
          <Button label={t('Browse services')} icon="pi pi-search" />
        </Link>
        <Link to="/">
          <Button label={t('Home')} icon="pi pi-home" className="p-button-outlined" />
        </Link>
      </div>
    </div>
  );
}
