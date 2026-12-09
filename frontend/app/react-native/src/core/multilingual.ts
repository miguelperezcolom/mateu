/**
 * `@Multilingual` fields on the React Native core (the native app and the React web renderers):
 * the rules are libs/mateu's `multilingual.ts` (through src/shared/mateuLib.ts — one copy), plus
 * the one thing that differs here: how a translation is asked for. The answer of `translate-<field>`
 * is a data-only fragment, `data._translations`, which the controller hands to the field data
 * handler registered under that key. Translations run ONE AT A TIME per controller, so two fields
 * translating at once never take each other's answer.
 */
import { textsOf, type Texts } from '../shared/mateuLib.ts';

export * from '../shared/mateuLib.ts';

/** What a translation needs from the view controller. */
export interface TranslatingController {
  registerFieldDataHandler(fieldId: string, handler: (data: unknown) => void): void;
  unregisterFieldDataHandler(fieldId: string): void;
  runAction(actionId: string, parameters?: Record<string, unknown>, silent?: boolean, background?: boolean): Promise<boolean>;
}

/** The key the translations travel under. */
export const TRANSLATIONS_KEY = '_translations';

const queues = new WeakMap<object, Promise<unknown>>();

/** Asks for the translations; resolves with them, or null when the answer brought none. */
export function requestTranslations(controller: TranslatingController, actionId: string,
                                    parameters: Record<string, unknown>): Promise<Texts | null> {
  const before = queues.get(controller) ?? Promise.resolve();
  const mine = before.catch(() => undefined).then(async () => {
    let answer: unknown = null;
    controller.registerFieldDataHandler(TRANSLATIONS_KEY, (data) => { answer = data; });
    try {
      await controller.runAction(actionId, parameters, true, true);
    } finally {
      controller.unregisterFieldDataHandler(TRANSLATIONS_KEY);
    }
    const texts = textsOf(answer);
    return Object.keys(texts).length ? texts : null;
  });
  queues.set(controller, mine);
  return mine;
}
