import { useEffect, useState } from 'react';
import { Dialog } from 'primereact/dialog';
import { Button } from 'primereact/button';
import { Dropdown } from 'primereact/dropdown';
import { InputSwitch } from 'primereact/inputswitch';
import { availabilityApi } from '../../api/client';
import { apiErrorMessage } from '../../utils/bookingStatus';
import { t } from '../../i18n';

interface Day {
  dayOfWeek: number;
  isAvailable: boolean;
  startTime: string;
  endTime: string;
}

interface ServiceSchedule {
  serviceId: string;
  name: string;
  schedule: Day[];
}

// Week starts on Monday, as on Tunisian calendars; dayOfWeek keeps JS numbering (0 = Sunday).
const WEEK = [
  { dayOfWeek: 1, label: t('Monday') },
  { dayOfWeek: 2, label: t('Tuesday') },
  { dayOfWeek: 3, label: t('Wednesday') },
  { dayOfWeek: 4, label: t('Thursday') },
  { dayOfWeek: 5, label: t('Friday') },
  { dayOfWeek: 6, label: t('Saturday') },
  { dayOfWeek: 0, label: t('Sunday') },
];

const DEFAULT_DAY = { isAvailable: true, startTime: '09:00', endTime: '23:00' };

function toWeek(schedule: Day[]): Day[] {
  return WEEK.map(({ dayOfWeek }) => {
    const found = schedule.find((d) => d.dayOfWeek === dayOfWeek);
    return found ? { ...found } : { dayOfWeek, ...DEFAULT_DAY };
  });
}

const sameSchedule = (a: Day[], b: Day[]) => JSON.stringify(toWeek(a)) === JSON.stringify(toWeek(b));

/**
 * Edit the days and hours a provider works. Applies to all services (default)
 * or one. With no schedule saved, every day is bookable.
 */
export default function WorkingHoursDialog({
  visible,
  onHide,
  onSaved,
  notify,
}: {
  visible: boolean;
  onHide: () => void;
  onSaved: () => void;
  notify: (severity: 'success' | 'error', summary: string, detail?: string) => void;
}) {
  const [services, setServices] = useState<ServiceSchedule[]>([]);
  const [target, setTarget] = useState<string>('all');
  const [week, setWeek] = useState<Day[]>(toWeek([]));
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!visible) return;
    availabilityApi
      .getProviderSchedules()
      .then((response) => {
        const list: ServiceSchedule[] = response.data.data?.services || [];
        setServices(list);
        setTarget('all');
        setWeek(toWeek(list[0]?.schedule ?? []));
      })
      .catch((error) => notify('error', t('Error'), apiErrorMessage(error, 'Failed to load working hours')));
  }, [visible, notify]);

  const chooseTarget = (value: string) => {
    setTarget(value);
    const source = value === 'all' ? services[0] : services.find((s) => s.serviceId === value);
    setWeek(toWeek(source?.schedule ?? []));
  };

  const update = (dayOfWeek: number, changes: Partial<Day>) =>
    setWeek((prev) => prev.map((d) => (d.dayOfWeek === dayOfWeek ? { ...d, ...changes } : d)));

  const invalid = week.some((d) => d.isAvailable && d.endTime <= d.startTime);
  const differs =
    target === 'all' && services.length > 1 && services.some((s) => !sameSchedule(s.schedule, services[0].schedule));

  const save = async () => {
    setSaving(true);
    try {
      await availabilityApi.setProviderSchedule(week, target === 'all' ? undefined : [target]);
      notify('success', t('Working hours saved'), t('Couples can only request the days you work.'));
      onSaved();
      onHide();
    } catch (error) {
      notify('error', t('Error'), apiErrorMessage(error, 'Could not save working hours'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog
      header={t('Working days and hours')}
      visible={visible}
      onHide={onHide}
      style={{ width: '560px' }}
      breakpoints={{ '600px': '95vw' }}
      footer={
        <div className="flex justify-content-end gap-2">
          <Button label={t('Cancel')} className="p-button-text" onClick={onHide} />
          <Button label={t('Save hours')} icon="pi pi-check" onClick={save} loading={saving} disabled={invalid || services.length === 0} />
        </div>
      }
    >
      {services.length === 0 ? (
        <p className="m-0 text-color-secondary">{t('Add a service first; working hours apply to services.')}</p>
      ) : (
        <div className="flex flex-column gap-3">
          <div>
            <label htmlFor="hours-target" className="services-form-label">{t('Apply to')}</label>
            <Dropdown
              inputId="hours-target"
              value={target}
              options={[
                { label: t('All my services'), value: 'all' },
                ...services.map((s) => ({ label: s.name, value: s.serviceId })),
              ]}
              onChange={(e) => chooseTarget(e.value)}
              className="w-full"
            />
            {differs && (
              <small className="block mt-1 text-orange-600">
                {t('Your services currently have different hours; saving replaces them all with these.')}
              </small>
            )}
          </div>

          <table className="working-hours">
            <tbody>
              {week.map((day) => {
                const label = WEEK.find((w) => w.dayOfWeek === day.dayOfWeek)!.label;
                const badRange = day.isAvailable && day.endTime <= day.startTime;
                return (
                  <tr key={day.dayOfWeek}>
                    <th scope="row">{label}</th>
                    <td>
                      <InputSwitch
                        checked={day.isAvailable}
                        onChange={(e) => update(day.dayOfWeek, { isAvailable: !!e.value })}
                        aria-label={day.isAvailable ? t('{{day}}: open', { day: label }) : t('{{day}}: closed', { day: label })}
                      />
                    </td>
                    <td className={day.isAvailable ? 'working-hours-slot' : 'working-hours-slot is-closed'}>
                      {day.isAvailable ? (
                        <span className="working-hours-times">
                          <input
                            type="time"
                            className="p-inputtext p-component"
                            value={day.startTime}
                            onChange={(e) => update(day.dayOfWeek, { startTime: e.target.value })}
                            aria-label={t('{{day}} opening time', { day: label })}
                          />
                          <span aria-hidden="true">–</span>
                          <input
                            type="time"
                            className={`p-inputtext p-component ${badRange ? 'p-invalid' : ''}`}
                            value={day.endTime}
                            onChange={(e) => update(day.dayOfWeek, { endTime: e.target.value })}
                            aria-label={t('{{day}} closing time', { day: label })}
                            aria-invalid={badRange}
                          />
                        </span>
                      ) : (
                        <span className="text-color-secondary">{t('Closed')}</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {invalid && <small className="text-red-600">{t('Closing time must be after opening time.')}</small>}
          <small className="text-color-secondary">
            {t("Days marked closed can't be requested by couples. To close a specific date, use Block dates.")}
          </small>
        </div>
      )}
    </Dialog>
  );
}
