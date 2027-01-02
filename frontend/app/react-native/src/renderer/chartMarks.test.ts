import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chartMarks } from './chartGeometry.ts';
import { chartPointParameters, SERIES_LIGHT } from '../../../../web/monorepo/libs/mateu/src/mateu/ui/infra/ui/chartSeries.ts';

const two = [{ label: 'Booked', data: [1, 2] }, { label: 'Free', data: [4, 3] }];

test('every bar, point and slice knows which series and value it is', () => {
  const bars = chartMarks('bar', 2, two, 340, 200, 28);
  assert.deepEqual(bars.map((m) => `${m.kind}:${m.dataset}:${m.index}`), ['bar:0:0', 'bar:0:1', 'bar:1:0', 'bar:1:1']);
  const points = chartMarks('line', 2, two, 340, 200, 28);
  assert.equal(points.length, 4);
  assert.ok(points.every((m) => m.kind === 'point'));
  assert.deepEqual(chartMarks('pie', 2, two, 340, 200, 28).map((m) => m.index), [0, 1]);
});

test('a slice that is the whole pie is still drawn', () => {
  const [only] = chartMarks('pie', 1, [{ data: [5] }], 340, 200, 28);
  assert.equal(only.kind === 'slice' && only.path.split('A').length, 3);
});

test('an action is told the point as the web tells it, in the web colours', () => {
  assert.deepEqual(chartPointParameters({ labels: ['Mon', 'Tue'], datasets: two }, 1, 0), { _label: 'Mon', _dataset: 'Free', _index: 0, _value: 4 });
  assert.equal(chartPointParameters({ labels: [], datasets: two }, 0, 7), undefined);
  assert.equal(SERIES_LIGHT[0], '#257de0');
});
