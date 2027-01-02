// `${state.x}` / `${data.x}` in the props of the components drawn from their metadata, and in a
// confirm dialog (the web: libs/mateu componentTextProps.ts — the same table, not a copy).
import test from 'node:test';
import assert from 'node:assert/strict';
import { dialogTexts, resolvedComponent } from './componentTexts.ts';

const of = (metadata: Record<string, unknown>) => ({ type: 'ClientSide', metadata, children: [] });
const ctx = { state: { position: '39,3', name: 'Ana', holds: '${state.position}' }, data: { n: 2 } };

test('a text of a component that draws it as it comes is resolved', () => {
  const map = of({ type: 'Map', position: '${state.position}', markers: [{ label: '${data.n} rooms' }] });
  const out = resolvedComponent(map, ctx, new Set()).metadata as Record<string, any>;
  assert.equal(out.position, '39,3');
  assert.equal(out.markers[0].label, '2 rooms');
});

test('a component that resolves again gets a value holding ${…} escaped, never evaluated twice', () => {
  const tip = of({ type: 'Tooltip', text: 'x ${state.holds}' });
  const out = resolvedComponent(tip, ctx, new Set(['Tooltip'])).metadata as Record<string, any>;
  assert.equal(out.text, 'x \\${state.position}');
});

test('the same object when nothing is a template', () => {
  const c = of({ type: 'Map', position: '1,1' });
  assert.equal(resolvedComponent(c, ctx, new Set()), c);
});

test('a confirm dialog says the values', () => {
  const out = dialogTexts({ header: 'Bye ${state.name}', confirmText: 'Remove ${state.name}', canCancel: true }, ctx);
  assert.equal(out.header, 'Bye Ana');
  assert.equal(out.confirmText, 'Remove Ana');
  assert.equal(out.canCancel, true);
});
