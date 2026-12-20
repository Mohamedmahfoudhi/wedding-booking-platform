import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ProgressBar } from 'primereact/progressbar';
import { availabilityApi, providerServicesApi, providersApi } from '../../api/client';
import { ProviderProfile, Service } from '../../types';
import { t } from '../../i18n';

interface Step {
  label: string;
  done: boolean;
  link: string;
}

/**
 * Dashboard checklist of what makes a profile convert: shown until every step
 * is done.
 */
export default function ProfileCompleteness() {
  const [steps, setSteps] = useState<Step[] | null>(null);

  useEffect(() => {
    Promise.all([
      providersApi.getProfile(),
      providerServicesApi.getAll(1, 100),
      availabilityApi.getProviderSchedules(),
    ])
      .then(([profileRes, servicesRes, schedulesRes]) => {
        const profile: ProviderProfile = profileRes.data.data?.profile ?? profileRes.data.data;
        const services: Service[] = servicesRes.data.data?.services || [];
        const schedules: { schedule: unknown[] }[] = schedulesRes.data.data?.services || [];
        setSteps([
          { label: t('Add your logo'), done: !!profile.logo, link: '/provider/settings' },
          { label: t('Add a cover photo'), done: !!profile.coverImage, link: '/provider/settings' },
          {
            label: t('Describe your business (at least 80 characters)'),
            done: (profile.description?.trim().length ?? 0) >= 80,
            link: '/provider/settings',
          },
          { label: t('Add your phone number'), done: !!profile.phone, link: '/provider/settings' },
          { label: t('Set your city and governorate'), done: !!profile.city && !!profile.governorate, link: '/provider/settings' },
          {
            label: t('Get a service approved'),
            done: services.some((s) => s.status === 'approved'),
            link: '/provider/services',
          },
          {
            label: t('Show at least 3 photos on a service'),
            done: services.some((s) => (s.images?.length ?? 0) >= 3),
            link: '/provider/services',
          },
          {
            label: t('Set your working days and hours'),
            done: schedules.some((s) => s.schedule.length > 0),
            link: '/provider/calendar',
          },
        ]);
      })
      .catch(() => setSteps([]));
  }, []);

  if (!steps || steps.length === 0) return null;
  const done = steps.filter((s) => s.done).length;
  if (done === steps.length) return null;
  const percent = Math.round((done / steps.length) * 100);

  return (
    <div className="dashboard-panel mb-3" aria-labelledby="completeness-title">
      <div className="dashboard-panel-head">
        <h2 id="completeness-title" className="dashboard-panel-title">{t('Complete your profile · {{percent}}%', { percent })}</h2>
      </div>
      <ProgressBar value={percent} showValue={false} style={{ height: 6 }} className="mb-3" aria-label={`Profile ${percent}% complete`} />
      <p className="text-sm text-color-secondary mt-0">{t('Complete profiles get more requests: couples compare photos, details and reviews.')}</p>
      <ul className="completeness-list">
        {steps.map((step) => (
          <li key={step.label} className={step.done ? 'is-done' : ''}>
            <i className={step.done ? 'pi pi-check-circle' : 'pi pi-circle'} aria-hidden="true" />
            {step.done ? (
              <span>{step.label}</span>
            ) : (
              <Link to={step.link}>{step.label}</Link>
            )}
            <span className="sr-only">{step.done ? t('(done)') : t('(to do)')}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
