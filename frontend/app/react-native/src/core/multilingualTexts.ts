import { chromeCatalogue } from '../shared/mateuLib.ts';
import { chromeLanguageOf } from './chromeLanguage.ts';

/** The multilingual field's own words — the web catalogue's (libs/mateu chromeTexts.ts), one copy. */
export interface MultilingualTexts {
  language: string;
  showAll: string;
  showOne: string;
  translate: string;
  translateFrom: (language: string) => string;
  auto: string;
  machine: string;
  missing: string;
  translating: string;
  translateFailed: string;
}

export function multilingualTexts(locale: string | null | undefined): MultilingualTexts {
  const t = chromeCatalogue(chromeLanguageOf(locale));
  return {
    language: t.multilingualLanguage,
    showAll: t.multilingualShowAll,
    showOne: t.multilingualShowOne,
    translate: t.multilingualTranslate,
    translateFrom: (language) => t.multilingualTranslateFrom.replace('{language}', language),
    auto: t.multilingualAuto,
    machine: t.multilingualMachine,
    missing: t.multilingualMissing,
    translating: t.multilingualTranslating,
    translateFailed: t.multilingualTranslateFailed,
  };
}
