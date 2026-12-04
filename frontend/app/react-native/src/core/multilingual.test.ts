import { test } from 'node:test';
import assert from 'node:assert/strict';
import { initialLanguage, mergeTranslations, requestTranslations, snapshotOf } from './multilingual.ts';
import { multilingualTexts } from './multilingualTexts.ts';

function fakeController(answers: Record<string, unknown>[]) {
  const handlers: Record<string, (d: unknown) => void> = {};
  const sent: string[] = [];
  return {
    sent,
    registerFieldDataHandler(id: string, h: (d: unknown) => void) { handlers[id] = h; },
    unregisterFieldDataHandler(id: string) { delete handlers[id]; },
    async runAction(actionId: string) {
      sent.push(actionId);
      await new Promise((r) => setTimeout(r, 5));
      const data = answers.shift();
      if (data) for (const [k, v] of Object.entries(data)) handlers[k]?.(v);
      return true;
    },
  };
}

test('the rules are the web ones', () => {
  assert.equal(initialLanguage(['es', 'en'], 'en-US'), 'en');
  const merged = mergeTranslations({ es: 'Mesa', de: 'Tisch' }, new Set(), { en: 'Table', de: 'X' }, snapshotOf({ es: 'Mesa' }, ['en', 'de']));
  assert.deepEqual(merged.texts, { es: 'Mesa', de: 'Tisch', en: 'Table' });
});

test('translations run one at a time and each gets its own answer', async () => {
  const c = fakeController([{ _translations: { en: 'Table' } }, { _translations: { en: 'Chair' } }]);
  const [a, b] = await Promise.all([
    requestTranslations(c, 'translate-name', { _text: 'Mesa' }),
    requestTranslations(c, 'translate-note', { _text: 'Silla' }),
  ]);
  assert.deepEqual(a, { en: 'Table' });
  assert.deepEqual(b, { en: 'Chair' });
  assert.deepEqual(c.sent, ['translate-name', 'translate-note']);
});

test('an answer without translations is none', async () => {
  assert.equal(await requestTranslations(fakeController([{}]), 'translate-name', {}), null);
});

test('the words follow the UI language', () => {
  assert.equal(multilingualTexts('es-ES').translate, 'Traducir');
  assert.equal(multilingualTexts('de').translateFrom('Englisch'), 'Aus Englisch übersetzen');
  assert.equal(multilingualTexts('ja').showAll, 'Show all languages');
});
