import { chromeLanguageOf, type ChromeLanguage } from './chromeLanguage.ts';

/** The level switcher's own words (navigation in depth §7) — the same as libs/mateu's chromeTexts. */
export interface LevelSwitcherTexts {
  /** The ▾ button's name: "Switch ACME Corp". */
  switchLevel: (label: string) => string;
  findRecord: string;
  recentRecords: string;
  noRecordMatches: string;
}

const TEXTS: Record<ChromeLanguage, LevelSwitcherTexts> = {
  en: { switchLevel: (l) => `Switch ${l}`, findRecord: 'Find…', recentRecords: 'Recent', noRecordMatches: 'No matches' },
  es: { switchLevel: (l) => `Cambiar ${l}`, findRecord: 'Buscar…', recentRecords: 'Recientes', noRecordMatches: 'Sin coincidencias' },
  fr: { switchLevel: (l) => `Changer ${l}`, findRecord: 'Rechercher…', recentRecords: 'Récents', noRecordMatches: 'Aucun résultat' },
  de: { switchLevel: (l) => `${l} wechseln`, findRecord: 'Suchen…', recentRecords: 'Zuletzt besucht', noRecordMatches: 'Keine Treffer' },
  pt: { switchLevel: (l) => `Trocar ${l}`, findRecord: 'Procurar…', recentRecords: 'Recentes', noRecordMatches: 'Nenhum resultado' },
  it: { switchLevel: (l) => `Cambia ${l}`, findRecord: 'Cerca…', recentRecords: 'Recenti', noRecordMatches: 'Nessun risultato' },
};

export function levelSwitcherTexts(locale: string | null | undefined): LevelSwitcherTexts {
  return TEXTS[chromeLanguageOf(locale)];
}

/** Every language's texts (the completeness test reads them). */
export const ALL_LEVEL_SWITCHER_TEXTS: Readonly<Record<ChromeLanguage, LevelSwitcherTexts>> = TEXTS;
