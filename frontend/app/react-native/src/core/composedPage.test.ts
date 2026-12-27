import { test } from 'node:test';
import assert from 'node:assert/strict';
import { composedPage, retitled } from './composedPage.ts';

const text = (id: string, meta: Record<string, unknown> = {}) => ({ type: 'ClientSide', id, metadata: { type: 'Text', ...meta } });
const grid = { type: 'ClientSide', metadata: { type: 'ResponsiveGrid' }, children: [text('kpi')] };
const titleOf = (c: unknown) => (c as { metadata?: { title?: string } }).metadata?.title;
const server = (pageType: string, route = '') => ({ type: 'ServerSide', pageType, route });

test('a dashboard with nothing naming it becomes a page titled as the window', () => {
  const page = composedPage(server('dashboard'), grid, 'Ops dashboard') as { metadata: Record<string, unknown>; children: unknown[] };
  assert.equal(page.metadata['type'], 'Page');
  assert.equal(page.metadata['title'], 'Ops dashboard');
  assert.deepEqual(page.children, [grid]);
  assert.equal(titleOf(retitled(page, 'Night shift')), 'Night shift');
});

test('a listing or a form without a title takes it in its own header', () => {
  const crud = { type: 'ClientSide', metadata: { type: 'Crud' } };
  const titled = composedPage(server('collection'), crud, 'Orders') as { metadata: Record<string, unknown> };
  assert.equal(titled.metadata['type'], 'Crud');
  assert.equal(titled.metadata['title'], 'Orders');
});

test('a page that names itself, a form, a process, an island and a nameless window stay as they are', () => {
  const named = { type: 'ClientSide', metadata: { type: 'Page' } };
  assert.equal(composedPage(server('dashboard'), named, 'X'), named);
  const own = { type: 'ClientSide', metadata: { type: 'VerticalLayout' }, children: [text('t', { container: 'h2', text: 'Mine' }), grid] };
  assert.equal(composedPage(server('dashboard'), own, 'X'), own);
  assert.equal(composedPage(server('form'), grid, 'X'), grid);
  assert.equal(composedPage(server('process'), grid, 'X'), grid);
  assert.equal(composedPage(server('dashboard', '/x?_embeddedMediator=1'), grid, 'X'), grid);
  assert.equal(composedPage(server('dashboard'), grid, ''), grid);
  assert.equal(retitled(named, 'Y'), undefined);
});
