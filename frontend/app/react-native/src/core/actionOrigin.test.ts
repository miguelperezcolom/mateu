import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { cleanOrigin, defaultOrigin } from './actionOrigin.ts';

describe('actionOrigin', () => {
  it('the caller\'s say wins', () => {
    assert.deepEqual(defaultOrigin({ kind: 'shortcut', controlId: 'save' }, false), { kind: 'shortcut', controlId: 'save' });
  });
  it('untold: a silent run is a trigger, anything else a press', () => {
    assert.deepEqual(defaultOrigin(undefined, true), { kind: 'trigger' });
    assert.deepEqual(defaultOrigin(undefined, false), { kind: 'click' });
  });
  it('blank members are not sent', () => {
    assert.deepEqual(cleanOrigin({ kind: 'event', controlId: ' ', fieldId: '' }), { kind: 'event' });
  });
});
