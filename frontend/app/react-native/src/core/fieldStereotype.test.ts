import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fieldStereotype } from './uxRules.ts';

test('a multiline field that names no other widget is a textarea', () => {
  assert.equal(fieldStereotype({ multiline: true }), 'textarea');
  assert.equal(fieldStereotype({ multiline: true, stereotype: 'regular' }), 'textarea');
  assert.equal(fieldStereotype({ stereotype: 'textarea' }), 'textarea');
});

test('a declared widget and plain text keep their stereotype', () => {
  assert.equal(fieldStereotype({ multiline: true, stereotype: 'plainText' }), 'plainText');
  assert.equal(fieldStereotype({ multiline: true, stereotype: 'richText' }), 'richText');
  assert.equal(fieldStereotype({ stereotype: 'regular' }), 'regular');
  assert.equal(fieldStereotype({}), '');
  assert.equal(fieldStereotype(undefined), '');
});
