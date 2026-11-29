import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CHROME_LANGUAGES } from '../core/chromeLanguage.ts';
import { OFFLINE_TEXTS, agoText, localizedRefusal, offlineTexts } from './offlineTexts.ts';
import { FILE_NOT_ACCEPTED, FILE_NOT_UPLOADED, FILE_TOO_LARGE, FILES_NOT_SUPPORTED } from '../shared/offlineEngine.ts';

test('every offline text exists, non-empty, in the six chrome languages', () => {
  const keys = Object.keys(OFFLINE_TEXTS.en).sort();
  for (const lang of CHROME_LANGUAGES) {
    const texts = OFFLINE_TEXTS[lang] as unknown as Record<string, unknown>;
    assert.deepEqual(Object.keys(texts).sort(), keys, lang);
    for (const k of keys) {
      const v = texts[k];
      const out = typeof v === 'function' ? (v as (x: unknown) => string)(lang === 'en' ? 2 : 3) : v;
      assert.equal(typeof out, 'string', `${lang}.${k}`);
      assert.ok((out as string).trim().length > 0, `${lang}.${k}`);
      if (typeof v === 'function') assert.ok(!(out as string).includes('{n}'), `${lang}.${k} left a placeholder`);
    }
  }
});

test('the language follows the UI locale; plurals and "ago"', () => {
  assert.equal(offlineTexts('es-ES').syncNow, 'Sincronizar ahora');
  assert.equal(offlineTexts('pt-BR').syncNow, 'Sincronizar agora');
  assert.equal(offlineTexts('xx').syncNow, 'Sync now');
  const en = offlineTexts('en');
  assert.equal(en.attention(1), '1 needs attention');
  assert.equal(en.attention(3), '3 need attention');
  assert.equal(en.readyForOffline(1234), 'Ready for offline · 1234 records');
  assert.equal(agoText(en, 0, 30_000), 'just now');
  assert.equal(agoText(en, 0, 2 * 3600_000), '2 h ago');
  assert.equal(agoText(en, 0, 3 * 86400_000), '3 days ago');
});

test('the engine\'s file refusals are shown in the UI\'s language', () => {
  const es = offlineTexts('es');
  for (const m of [FILE_TOO_LARGE, FILE_NOT_ACCEPTED, FILES_NOT_SUPPORTED, FILE_NOT_UPLOADED]) {
    assert.notEqual(localizedRefusal(m, es), m, m);
    assert.equal(localizedRefusal(m, offlineTexts('en')), m, 'English is the engine\'s own text');
  }
  assert.equal(localizedRefusal('Anything else', es), 'Anything else');
});
