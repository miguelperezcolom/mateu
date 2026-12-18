// Fuzzed wire trees (conformance matrix): a null child / non-list children never reach a renderer
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isWireNode, saneWireTree, wireChildrenOf } from './wireTree.ts';

const text = (t: string) => ({ type: 'ClientSide', metadata: { type: 'Text', text: t }, children: [] });

test('a null child is dropped, its siblings stay (in place, the same objects)', () => {
  const marker = text('fuzz-marker-1007');
  const stat = { type: 'ClientSide', metadata: { type: 'Stat', label: '0' }, children: [null] };
  const root = { type: 'ClientSide', metadata: { type: 'VerticalLayout' }, children: [marker, stat] };
  assert.equal(saneWireTree(root), root);
  assert.deepEqual(stat.children, []);
  assert.equal(root.children[0], marker);
  assert.equal(root.children.length, 2);
});

test('children that are not a list become an empty list; strings and lists are no nodes', () => {
  const odd = { type: 'ClientSide', metadata: { type: 'Card' }, children: 'nope' as unknown };
  const deep = { type: 'ClientSide', metadata: { type: 'Card' }, children: [7, 'x', [text('a')], text('b')] };
  saneWireTree({ type: 'ClientSide', metadata: { type: 'VerticalLayout' }, children: [odd, deep] });
  assert.deepEqual(odd.children, []);
  assert.deepEqual((deep.children as { metadata: { text: string } }[]).map((c) => c.metadata.text), ['b']);
  assert.equal(isWireNode('x'), false);
  assert.equal(isWireNode([]), false);
  assert.deepEqual(wireChildrenOf(null), []);
});

test('a well-formed tree is left untouched; a deep tree and a shared node are fine', () => {
  const leaf = text('leaf');
  const ok = { type: 'ClientSide', metadata: { type: 'VerticalLayout' }, children: [leaf, leaf] };
  const before = ok.children;
  saneWireTree(ok);
  assert.equal(ok.children, before);
  let node: Record<string, unknown> = { type: 'ClientSide', metadata: { type: 'Text' }, children: [null] };
  for (let i = 0; i < 200; i++) node = { type: 'ClientSide', metadata: { type: 'VerticalLayout' }, children: [node] };
  saneWireTree(node);
  assert.equal(saneWireTree(null), null);
});
