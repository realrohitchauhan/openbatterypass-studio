import { de } from './de.ts';
import { en } from './en.ts';
import { fr } from './fr.ts';
import {
  LOCALE_STORAGE_KEY,
  SUPPORTED_LOCALES,
  type BatteryPassFieldId,
  type LocaleCode,
  type TranslationBundle,
} from './types.ts';
import { zh } from './zh.ts';

export const TRANSLATIONS: Record<LocaleCode, TranslationBundle> = {
  en,
  de,
  fr,
  zh,
};

export function isSupportedLocale(value: string | null | undefined): value is LocaleCode {
  return typeof value === 'string' && (SUPPORTED_LOCALES as readonly string[]).includes(value);
}

export function getInitialLocale(): LocaleCode {
  if (typeof window === 'undefined') {
    return 'en';
  }
  try {
    const saved = window.localStorage.getItem(LOCALE_STORAGE_KEY);
    if (isSupportedLocale(saved)) {
      return saved;
    }
    const nav = window.navigator.language.toLowerCase().slice(0, 2);
    if (isSupportedLocale(nav)) {
      return nav;
    }
  } catch {
    // Ignore storage access errors in restricted frames
  }
  return 'en';
}

export function persistLocale(locale: LocaleCode): void {
  if (typeof window === 'undefined') {
    return;
  }
  try {
    window.localStorage.setItem(LOCALE_STORAGE_KEY, locale);
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export function getTranslations(locale: LocaleCode): TranslationBundle {
  return TRANSLATIONS[locale];
}

export function formatMessage(
  template: string,
  params: Readonly<Record<string, string | number>>,
): string {
  return template.replace(/\{([a-zA-Z0-9_]+)\}/g, (match, key: string) => {
    const val = params[key];
    return val === undefined ? match : String(val);
  });
}

export function getLocalizedFieldLabel(bundle: TranslationBundle, fieldId: string, fallback: string): string {
  const typed = fieldId as BatteryPassFieldId;
  return bundle.fields[typed] ?? fallback;
}

export function getLocalizedUnit(bundle: TranslationBundle, unit: string | undefined): string {
  if (!unit) {
    return '';
  }
  return bundle.units[unit] ?? unit;
}

export { LOCALE_STORAGE_KEY, SUPPORTED_LOCALES };
export type { BatteryPassFieldId, LocaleCode, TranslationBundle };
