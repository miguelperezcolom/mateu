import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { isExternalRoute, rowRouteOf } from './rowOpen.ts';

/**
 * The row-route corpus (conformance/client/row-routes.json) on the phone: where a click on a listing
 * row goes — the same rule as libs/mateu, Redwood and IntelliJ.
 */
interface Case {
  name: string; template: string; row: Record<string, unknown>; current: string;
  state?: Record<string, unknown>; data?: Record<string, unknown>; route?: Record<string, unknown>;
  expected: string | null;
}
const corpus = JSON.parse(readFileSync(
  fileURLToPath(new URL('../../../../../conformance/client/row-routes.json', import.meta.url)), 'utf8',
)) as { cases: Case[] };

for (const c of corpus.cases) {
  test(`row routes corpus — ${c.name}`, () => {
    const route = rowRouteOf(c.template, c.row, { state: c.state, data: c.data, route: c.route }, c.current);
    const normalized = route === undefined ? null : isExternalRoute(route) ? route : route.replace(/^\/+/, '');
    assert.equal(normalized, c.expected);
  });
}

test('the route scope falls back to the route parameters the view data carries', () => {
  assert.equal(
    rowRouteOf('/customers/${route.customerId}/orders/${row.id}', { id: 1 }, { data: { _routeParams: { customerId: 'acme' } } }, '/x'),
    'customers/acme/orders/1',
  );
});
