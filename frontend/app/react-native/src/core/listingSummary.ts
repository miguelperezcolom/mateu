import { chromeLanguageOf, type ChromeLanguage } from './chromeLanguage.ts';
import { moneyNumberText, uiLocale } from './money.ts';
import { normalizeTone, type Tone } from './toneRules.ts';

/**
 * The always-visible summary band of a listing (wave 1 §3): the search answer's `summary`
 * (`data[<crud id>].summary` = `{lines: [{label?, values: [{label, value?, dataType, tone?}]}]}`)
 * drawn as a light band above the rows (or under them with `summaryPosition: "bottom"`). One line
 * per `lines[]`: the line's label (when present, emphasised) then each value as «Label value». It is
 * part of the search answer, so it follows the filters and disappears when a search returns none.
 * Money is written with the renderer's money rule (money.ts: the UI's locale), an integer without
 * decimals, any other number with the locale's ordinary formatting; a value with no number → "—".
 */

export interface SummaryValue {
  label: string;
  /** the value as text, ready to draw ("—" when the aggregate has none) */
  text: string;
  tone: Tone | null;
}

export interface SummaryLine {
  /** the line's own label (a currency, a group…); null = a single totals line */
  label: string | null;
  values: SummaryValue[];
}

type Dict = Record<string, unknown>;

/** The text of one summary value. */
export function summaryValueText(value: unknown, dataType: unknown, locale: string = uiLocale()): string {
  if (value === null || value === undefined || value === '') return '—';
  const n = typeof value === 'number' ? value : parseFloat(String(value));
  if (!Number.isFinite(n)) return String(value);
  if (dataType === 'money') return moneyNumberText(n, locale);
  try {
    return new Intl.NumberFormat(locale, dataType === 'integer' ? { maximumFractionDigits: 0 } : { maximumFractionDigits: 2 }).format(n);
  } catch {
    return dataType === 'integer' ? String(Math.round(n)) : String(n);
  }
}

/** The summary lines of a search answer (`data[<crud id>]`), or [] when it carries none. */
export function summaryLinesOf(listingData: unknown, locale: string = uiLocale()): SummaryLine[] {
  const summary = listingData && typeof listingData === 'object' ? (listingData as Dict)['summary'] : undefined;
  const lines = summary && typeof summary === 'object' ? (summary as Dict)['lines'] : undefined;
  if (!Array.isArray(lines)) return [];
  return lines
    .filter((l): l is Dict => !!l && typeof l === 'object')
    .map((l) => ({
      label: typeof l['label'] === 'string' && l['label'].trim() ? (l['label'] as string) : null,
      values: (Array.isArray(l['values']) ? (l['values'] as unknown[]) : [])
        .filter((v): v is Dict => !!v && typeof v === 'object')
        .map((v) => ({
          label: String(v['label'] ?? ''),
          text: summaryValueText(v['value'], v['dataType'], locale),
          tone: normalizeTone(v['tone']),
        })),
    }))
    .filter((l) => l.values.length > 0 || l.label !== null);
}

/** Where the band goes: under the rows with `summaryPosition: "bottom"`, else above them. */
export const summaryAtBottom = (metadata: Dict | null | undefined): boolean => metadata?.['summaryPosition'] === 'bottom';

/** One value as it reads: «Label value». */
export const summaryValueLabel = (v: { label: string; text: string }): string => (v.label ? `${v.label} ${v.text}` : v.text);

/** One line as one sentence (its accessible text): the line label, then each value, " · "-joined. */
export const summaryLineText = (line: SummaryLine): string =>
  [line.label, line.values.map(summaryValueLabel).join(' · ')].filter((s) => !!s).join('  ');

/** The renderer's own words for §1/§3: the density switch and the summary band's name. */
export interface BackofficeTexts {
  /** The density switch ("Compact view"). */
  compactView: string;
  /** The summary band's accessible name ("Summary"). */
  summary: string;
}

const TEXTS: Record<ChromeLanguage, BackofficeTexts> = {
  en: { compactView: 'Compact view', summary: 'Summary' },
  es: { compactView: 'Vista compacta', summary: 'Resumen' },
  fr: { compactView: 'Affichage compact', summary: 'Résumé' },
  de: { compactView: 'Kompakte Ansicht', summary: 'Zusammenfassung' },
  pt: { compactView: 'Vista compacta', summary: 'Resumo' },
  it: { compactView: 'Vista compatta', summary: 'Riepilogo' },
};

export function backofficeTexts(locale: string | null | undefined): BackofficeTexts {
  return TEXTS[chromeLanguageOf(locale)];
}

/** Every language's texts (the completeness test reads them). */
export const ALL_BACKOFFICE_TEXTS: Readonly<Record<ChromeLanguage, BackofficeTexts>> = TEXTS;
