import { Dropdown } from 'primereact/dropdown';
import { LANGUAGES, currentLanguage, setLanguage, Lang } from '../../i18n';

/** Compact language picker for headers. */
export default function LanguageSwitcher() {
  return (
    <Dropdown
      value={currentLanguage()}
      options={LANGUAGES}
      optionLabel="label"
      optionValue="code"
      onChange={(e) => setLanguage(e.value as Lang)}
      valueTemplate={(option: { code: Lang } | null) => (
        <span className="language-switcher-value">
          <i className="pi pi-globe" aria-hidden="true" />
          {(option?.code ?? currentLanguage()).toUpperCase()}
        </span>
      )}
      className="language-switcher"
      aria-label="Language / Langue / اللغة"
    />
  );
}
