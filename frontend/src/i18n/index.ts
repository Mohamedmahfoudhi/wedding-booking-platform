import i18next from 'i18next';
import { addLocale, locale as setPrimeLocale } from 'primereact/api';
import fr from './locales/fr.json';
import ar from './locales/ar.json';

/**
 * Translations use the English text as the key: `t('Find services')`.
 * English needs no file, and any string not translated yet shows in English
 * rather than as a raw key.
 */
export type Lang = 'fr' | 'ar' | 'en';

export const LANGUAGES: { code: Lang; label: string }[] = [
  { code: 'fr', label: 'Français' },
  { code: 'ar', label: 'العربية' },
  { code: 'en', label: 'English' },
];

const STORAGE_KEY = 'weddingbook.lang';
const LOCALE_TAG: Record<Lang, string> = { fr: 'fr-TN', ar: 'ar-TN', en: 'en-GB' };

function detectLanguage(): Lang {
  // A link can carry the language (?lang=ar), e.g. from a marketing campaign
  const fromUrl = new URLSearchParams(window.location.search).get('lang') as Lang | null;
  if (fromUrl && fromUrl in LOCALE_TAG) {
    try {
      localStorage.setItem(STORAGE_KEY, fromUrl);
    } catch {
      // storage unavailable
    }
    return fromUrl;
  }
  try {
    const saved = localStorage.getItem(STORAGE_KEY) as Lang | null;
    if (saved && LOCALE_TAG[saved]) return saved;
  } catch {
    // storage unavailable
  }
  // French by default; Arabic for Arabic browsers; English only when chosen.
  return (navigator.language || 'fr').slice(0, 2) === 'ar' ? 'ar' : 'fr';
}

// Month and day names for PrimeReact calendars
addLocale('fr', {
  firstDayOfWeek: 1,
  dayNames: ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'],
  dayNamesShort: ['dim', 'lun', 'mar', 'mer', 'jeu', 'ven', 'sam'],
  dayNamesMin: ['Di', 'Lu', 'Ma', 'Me', 'Je', 'Ve', 'Sa'],
  monthNames: ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'],
  monthNamesShort: ['janv', 'févr', 'mars', 'avr', 'mai', 'juin', 'juil', 'août', 'sept', 'oct', 'nov', 'déc'],
  today: "Aujourd'hui",
  clear: 'Effacer',
});
addLocale('ar', {
  firstDayOfWeek: 1,
  dayNames: ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'],
  dayNamesShort: ['أحد', 'إثنين', 'ثلاثاء', 'أربعاء', 'خميس', 'جمعة', 'سبت'],
  dayNamesMin: ['ح', 'ن', 'ث', 'ر', 'خ', 'ج', 'س'],
  monthNames: ['جانفي', 'فيفري', 'مارس', 'أفريل', 'ماي', 'جوان', 'جويلية', 'أوت', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'],
  monthNamesShort: ['جانفي', 'فيفري', 'مارس', 'أفريل', 'ماي', 'جوان', 'جويلية', 'أوت', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'],
  today: 'اليوم',
  clear: 'مسح',
});

function applyDocumentLanguage(lang: Lang): void {
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  setPrimeLocale(lang === 'en' ? 'en' : lang);
}

const initial = detectLanguage();

void i18next.init({
  lng: initial,
  fallbackLng: false,
  resources: {
    fr: { translation: fr },
    ar: { translation: ar },
    en: { translation: {} },
  },
  keySeparator: false,
  nsSeparator: false,
  returnEmptyString: false,
  interpolation: { escapeValue: false },
});
applyDocumentLanguage(initial);

/** Translate. Call at render time (not at module load) so the current language applies. */
export function t(key: string, options?: Record<string, unknown>): string {
  return i18next.t(key, options) as string;
}

/** Singular/plural sentence with {{count}}: tn('{{count}} review', '{{count}} reviews', n). */
export function tn(one: string, other: string, count: number, options?: Record<string, unknown>): string {
  return t(count === 1 ? one : other, { ...options, count });
}

export function currentLanguage(): Lang {
  return (i18next.language as Lang) || 'fr';
}

/** BCP 47 tag for date formatting in the current language. */
export function localeTag(): string {
  return LOCALE_TAG[currentLanguage()] ?? 'fr-TN';
}

/**
 * Locale for amounts. Arabic uses the Tunisian French grouping ("1 500"):
 * ar-TN would print "1.500", which reads as one dinar 500 millimes.
 */
export function numberLocaleTag(): string {
  return currentLanguage() === 'en' ? 'en-GB' : 'fr-TN';
}

export function setLanguage(lang: Lang): void {
  try {
    localStorage.setItem(STORAGE_KEY, lang);
  } catch {
    // storage unavailable: the choice lasts for this visit
  }
  // Reload so every label, including option lists built when a module loads,
  // comes out in the new language. Switching language is rare.
  window.location.reload();
}
