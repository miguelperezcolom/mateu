import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { trendLook } from '../shared/mateuLib.ts';
import { metricArrow, metricTone } from '../renderer/metricCard.ts';

// The KPI trend corpus (conformance/client/kpi-trend.json): the phone and the React renderers use
// libs/mateu's trendLook.ts through the shared door, so they answer exactly as the web does.
const corpus = JSON.parse(readFileSync(
  fileURLToPath(new URL('../../../../../conformance/client/kpi-trend.json', import.meta.url)), 'utf8',
)) as { cases: { name: string; trend: unknown; label: unknown; lowerIsBetter: boolean; delta: boolean; expected: unknown }[] };

for (const c of corpus.cases) {
  test(`kpi trend: ${c.name}`, () => {
    assert.deepEqual(trendLook(c.trend, c.label, c.lowerIsBetter, c.delta), c.expected);
  });
}

test('a MetricCard next to a count draws no arrow and no colour (3.4)', () => {
  const card = { title: 'Healthy', value: '3', trend: 'up', trendLabel: 'of 5' } as never;
  assert.equal(metricTone(card), 'neutral');
  assert.equal(metricArrow(card), '');
  assert.equal(metricArrow({ title: 'Runs', value: '9', trend: 'up', trendLabel: '+12%' } as never), '▲ ');
});
