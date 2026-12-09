import { z } from 'zod';

const localeSchema = z.enum([
  'en',
  'de-DE',
  'ja-JP',
  'zh-CN',
  'ru-RU',
  'fr-FR',
  'pl-PL',
  'nl-NL',
  'pt-BR',
  'zh-TW',
  'cs-CZ',
  'ko-KR',
  'it-IT',
  'es-ES',
  'sv-SE',
  'fi-FI',
]);

export const locales = localeSchema.options;
export type Locale = z.infer<typeof localeSchema>;
export const defaultLocale: Locale = 'en';

const languageLocales = new Map<string, Locale>(
  Object.entries({
    cs: 'cs-CZ',
    de: 'de-DE',
    en: 'en',
    es: 'es-ES',
    fi: 'fi-FI',
    fr: 'fr-FR',
    it: 'it-IT',
    ja: 'ja-JP',
    ko: 'ko-KR',
    nl: 'nl-NL',
    pl: 'pl-PL',
    pt: 'pt-BR',
    ru: 'ru-RU',
    sv: 'sv-SE',
    zh: 'zh-CN',
  }),
);
const browserLocaleSchema = z.object({ languages: z.array(z.string()), language: z.string() });
const zhSimplifiedSubtags = new Set(['hans', 'cn', 'sg', 'my']);
const zhTraditionalSubtags = new Set(['hant', 'tw', 'hk', 'mo']);

export function matchLocale(value: string): Locale | null {
  const requested = value.trim().replaceAll('_', '-').toLowerCase();
  const exact = locales.find((locale) => locale.toLowerCase() === requested);
  if (exact !== undefined) return exact;

  const [language = '', subtag = ''] = requested.split('-');
  if (language === 'zh') {
    if (zhSimplifiedSubtags.has(subtag)) return 'zh-CN';
    if (zhTraditionalSubtags.has(subtag)) return 'zh-TW';
  }
  return languageLocales.get(language) ?? null;
}

export function getBrowserLocale(): Locale {
  const source = browserLocaleSchema.safeParse(globalThis.navigator);
  if (!source.success) return defaultLocale;

  const requestedLocales = source.data.languages.length > 0 ? source.data.languages : [source.data.language];
  for (const requestedLocale of requestedLocales) {
    const locale = matchLocale(requestedLocale);
    if (locale !== null) return locale;
  }

  return defaultLocale;
}
