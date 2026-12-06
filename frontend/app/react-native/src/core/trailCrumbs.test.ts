import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clearSeenTitles, menuPathTo, noteTitleSeen, pageTrailCrumbs, trailOf } from './trailCrumbs.ts';

const trail = [
  { route: '/customers', label: 'Customers', kind: 'collection' },
  { route: '/customers/acme', kind: 'record' },
  { route: '/customers/acme/orders', label: 'Orders', kind: 'collection' },
];

test('the trail is read off the view data', () => {
  assert.deepEqual(trailOf({ _trail: trail, other: 1 }), trail);
  assert.deepEqual(trailOf({ _trail: 'nope' }), []);
  assert.deepEqual(trailOf(undefined), []);
});

test('a title seen at a level names it later, as an ancestor', () => {
  clearSeenTitles();
  // the customer page, reached on the way down: its own title names its level
  pageTrailCrumbs(trail.slice(0, 2), 'ACME Corp');
  assert.deepEqual(pageTrailCrumbs(trail, 'Orders').map((c) => c.text), ['Customers', 'ACME Corp', 'Orders']);
});

test('without having seen it, an ancestor is its id', () => {
  clearSeenTitles();
  assert.deepEqual(pageTrailCrumbs(trail, '').map((c) => c.text), ['Customers', 'acme', 'Orders']);
});

test('noteTitleSeen normalises the route', () => {
  clearSeenTitles();
  noteTitleSeen('customers/acme/', 'ACME');
  assert.equal(pageTrailCrumbs(trail, '')[1].text, 'ACME');
});

test('the menu path replaces the first level when the menu holds its exact route', () => {
  clearSeenTitles();
  const menu = [{ label: 'Sales', submenus: [{ label: 'Our customers', route: '/customers/' }] }];
  assert.deepEqual(pageTrailCrumbs(trail, '', menu), [
    { text: 'Sales' },
    { text: 'Our customers', route: '/customers' },
    { text: 'acme', route: '/customers/acme' },
    { text: 'Orders' },
  ]);
});

test('a menu that does not hold the first level leaves the trail as it is', () => {
  assert.equal(menuPathTo([{ label: 'Other', route: '/other' }], '/customers'), null);
  assert.equal(menuPathTo([{ label: 'Deeper', route: '/customers/acme' }], '/customers'), null);
});
