import { test } from 'node:test';
import assert from 'node:assert/strict';
import { barTitleOf, bodyRepeatsBar, backBarTitleOf } from './barTitle.ts';

test('the bar names the screen on view, not the app (RN-22)', () => {
  assert.equal(barTitleOf('Products', 'Acme backoffice'), 'Products');
});

test('until a screen names itself the bar keeps the app title, then the hub name', () => {
  assert.equal(barTitleOf(null, 'Acme backoffice'), 'Acme backoffice');
  assert.equal(barTitleOf('  ', 'Acme backoffice'), 'Acme backoffice');
  assert.equal(barTitleOf(undefined, null, 'Star Wars'), 'Star Wars');
  assert.equal(barTitleOf(undefined), 'Mateu');
});

test('a page header that repeats the bar drops its title; a different one stays', () => {
  assert.equal(bodyRepeatsBar('Products', 'Products'), true);
  assert.equal(bodyRepeatsBar(' products ', 'Products'), true, 'same words, any case and spacing');
  assert.equal(bodyRepeatsBar('Espresso machine', 'Products'), false);
  assert.equal(bodyRepeatsBar('Products', null), false, 'no bar (tabs): the body keeps its title');
  assert.equal(bodyRepeatsBar('', 'Products'), false);
});

test('a pushed screen\'s back bar: what the screen calls itself, not the key it was opened with', () => {
  assert.equal(backBarTitleOf('Pressure 1.5 bar', '01a228d1-5536-72b3-9b2c-7c96d09da795'), 'Pressure 1.5 bar');
  assert.equal(backBarTitleOf(null, 'New'), 'New');
  assert.equal(backBarTitleOf('  ', 'New'), 'New');
  assert.equal(backBarTitleOf(undefined, ''), '');
});

test('a title the bar cannot hold in its one line stays in the page, where it wraps', () => {
  const long = 'Vier kleine Hotels: Meer, Berge und Altstadt';
  assert.equal(bodyRepeatsBar(long, long), false);
});
