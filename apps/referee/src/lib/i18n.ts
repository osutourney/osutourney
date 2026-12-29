import { ES, type RefereeMessageKey } from './i18n-es';
import { EN } from './i18n-en';
export type { RefereeMessageKey };
export type RefereeLocale = "es" | "en"

const DICTS: Record<RefereeLocale, Record<RefereeMessageKey, string>> = {
  es: ES,
  en: EN,
}

export function createTranslator(locale: RefereeLocale) {
  const dict = DICTS[locale] ?? ES
  return (key: RefereeMessageKey): string => dict[key] ?? ES[key]
}
