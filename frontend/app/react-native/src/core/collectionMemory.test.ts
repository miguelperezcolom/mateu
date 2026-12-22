import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CollectionMemory, collectionKeyOf, memoryStore, pageHolds, pageOfRows, rowIdOf } from './collectionMemory.ts';
import { fetchPageRows, listingPageOfIncrement, routeOfStep, type PageFetchDeps } from './collectionPages.ts';

const rows = [{ id: 1, name: 'Ana' }, { id: 2, name: 'Bea' }, { id: 3, name: 'Carla' }];

test('a page of rows: ids, routes of a rowRoute listing, labels of the identifier column', () => {
  const page = pageOfRows(rows, { page: 0, size: 3, total: 7, routeOf: (r) => `/people/${r['id']}`, labelField: 'name' });
  assert.deepEqual(page, { ids: ['1', '2', '3'], routes: ['/people/1', '/people/2', '/people/3'], labels: ['Ana', 'Bea', 'Carla'], page: 0, size: 3, total: 7 });
  // rows opened by action carry no routes; a row with no id (a group marker) cannot be named
  const byAction = pageOfRows([...rows, { name: 'no id' }, { id: 9, __mateuGroup: {} }], { page: 1, size: 5 });
  assert.deepEqual(byAction, { ids: ['1', '2', '3'], routes: null, labels: null, page: 1, size: 5, total: null });
  assert.equal(rowIdOf({ id: { value: 'x' } }), 'x');
});

test('a record finds itself among the rows by route, else by its id segment', () => {
  const page = pageOfRows(rows, { page: 0, size: 3 });
  assert.equal(pageHolds(page, '/people/2/edit'), '2');
  assert.equal(pageHolds(page, '/people'), null);
  const routed = pageOfRows(rows, { page: 0, size: 3, routeOf: (r) => `people/${r['id']}` });
  assert.equal(pageHolds(routed, '/people/3/?tab=1'), '3');
});

test('back: the collection restores its offset and the opened row ONCE, and stops giving prev / next', () => {
  const memory = new CollectionMemory(memoryStore());
  const key = collectionKeyOf('/people?searchText=a', 'crud');
  memory.opened(key, { page: pageOfRows(rows, { page: 0, size: 3, total: 3 }), offset: 420, openedId: '2', query: { searchText: 'a', page: 0 } });
  assert.ok(memory.atRecord('/people/2'));
  assert.deepEqual(memory.takeReturn(key), { offset: 420, openedId: '2', query: { searchText: 'a', page: 0 } });
  assert.equal(memory.takeReturn(key), null);
  // the user is back at the collection: a record reached otherwise gets nothing automatic
  assert.equal(memory.atRecord('/people/2'), null);
});

test('Forward to the record a return left: the next Back restores as the first did', () => {
  const memory = new CollectionMemory(memoryStore());
  memory.opened('people', { page: pageOfRows(rows, { page: 0, size: 3, total: 3 }), offset: 420, openedId: '2' });
  memory.takeReturn('people');
  memory.revisited('/people/3');
  assert.equal(memory.takeReturn('people'), null, 'another record is not the one left');
  memory.revisited('/people/2');
  assert.ok(memory.atRecord('/people/2'));
  assert.equal(memory.takeReturn('people')?.offset, 420);
  assert.equal(memory.takeReturn('people'), null);
});

test('a cold deep link gets nothing; a record reached sideways becomes the row a return focuses', () => {
  const memory = new CollectionMemory(memoryStore());
  assert.equal(memory.atRecord('/people/2'), null);
  const key = collectionKeyOf('/people', 'crud');
  memory.opened(key, { page: pageOfRows(rows, { page: 0, size: 3, total: 3 }), offset: 0, openedId: '1', query: { page: 0 } });
  const at = memory.atRecord('/people/2');
  assert.deepEqual(at?.sideways, { prev: { route: '/people/1', label: null }, next: { route: '/people/3', label: null } });
  assert.equal(memory.takeReturn(key)?.openedId, '2');
});

test('the latest collection opened wins when two hold the record on screen', () => {
  const memory = new CollectionMemory(memoryStore());
  memory.opened('customers', { page: pageOfRows([{ id: 'acme' }, { id: 'globex' }], { page: 0, size: 10, routeOf: (r) => `/customers/${r['id']}` }), offset: 0, openedId: 'acme' });
  memory.opened('orders', { page: pageOfRows([{ id: '1001' }, { id: '1002' }], { page: 0, size: 10, routeOf: (r) => `/customers/acme/orders/${r['id']}` }), offset: 0, openedId: '1001' });
  assert.equal(memory.atRecord('/customers/acme/orders/1001')?.key, 'orders');
  // back at the orders (shown again): the customer page still steps between customers
  memory.takeReturn('orders');
  assert.equal(memory.atRecord('/customers/acme')?.key, 'customers');
});

test('a page step runs the server search for that page and lands on its first row', async () => {
  const memory = new CollectionMemory(memoryStore());
  memory.opened('k', {
    page: pageOfRows([{ id: 1 }, { id: 2 }], { page: 0, size: 2, total: 4 }), offset: 0, openedId: '2',
    replay: { kind: 'server', route: '/items', consumedRoute: '', serverSideType: 'x.Items', initiatorComponentId: 'ux_main', componentState: { searchText: 'q', page: 0, size: 2 }, listingId: 'crud' },
  });
  const sent: Record<string, unknown>[] = [];
  const deps: PageFetchDeps = {
    runAction: async (rq) => {
      sent.push(rq);
      return { fragments: [{ data: { crud: { page: { content: [{ id: 3 }, { id: 4 }], totalElements: 4 } } } }] };
    },
    fetchJson: async () => { throw new Error('not a rest source'); },
    sources: { resolve: (s) => s, pathOfField: (_s, f) => f },
  };
  const at = memory.atRecord('/items/2')!;
  assert.deepEqual(at.sideways.next, { page: 1, pick: 'first' });
  assert.equal(await routeOfStep(memory, at, at.sideways.next!, '/items/2', deps), '/items/3');
  assert.equal(sent[0]['actionId'], 'search');
  assert.deepEqual(sent[0]['componentState'], { searchText: 'q', page: 1, size: 2, crud_selected_items: [] });
  // the new page is remembered: its first row steps back across the edge
  const there = memory.atRecord('/items/3')!;
  assert.deepEqual(there.sideways, { prev: { page: 0, pick: 'last' }, next: { route: '/items/4', label: null } });
});

test('a REST source: server-paged asks with the page, fetched whole is cut here', async () => {
  const asked: Record<string, unknown>[] = [];
  const deps: PageFetchDeps = {
    runAction: async () => null,
    fetchJson: async (_s, state) => {
      asked.push(state);
      return { items: [{ id: 'a' }, { id: 'b' }, { id: 'c' }], total: 9 };
    },
    sources: { resolve: (s) => s, pathOfField: (_s, f) => f },
  };
  const paged = await fetchPageRows({ kind: 'rest', source: { url: '/x', itemsPath: 'items' }, state: { searchText: '' }, columnIds: ['id'], totalPath: 'total', pageSize: 3 }, 2, deps);
  assert.equal(asked[0]['page'], 2);
  assert.deepEqual(paged, { rows: [{ id: 'a' }, { id: 'b' }, { id: 'c' }], total: 9 });
  const whole = await fetchPageRows({ kind: 'rest', source: { url: '/x', itemsPath: 'items' }, state: {}, columnIds: ['id'], pageSize: 2 }, 1, deps);
  assert.deepEqual(whole, { rows: [{ id: 'c' }], total: 3 });
  const beyond = await fetchPageRows({ kind: 'rest', source: { url: '/x', itemsPath: 'items' }, state: {}, columnIds: ['id'], pageSize: 2 }, 5, deps);
  assert.deepEqual(beyond?.rows, []);
});

test('an increment with no listing page answers nothing', () => {
  assert.equal(listingPageOfIncrement({ fragments: [{ component: {} }] }, 'crud'), null);
  assert.deepEqual(listingPageOfIncrement({ fragments: [{ data: { page: { content: [{ id: 1 }], totalElements: 1 } } }] }, 'other'), { rows: [{ id: 1 }], total: 1 });
});

test('a remembered query asks for more than the opening rows when it searches, filters, sorts or pages', async () => {
  const { queryAsksMore } = await import('./collectionMemory.ts');
  assert.equal(queryAsksMore(null), false);
  assert.equal(queryAsksMore({ searchText: ' ', filters: { a: '' , b: [] }, sort: null, page: 0 }), false);
  assert.equal(queryAsksMore({ page: 2 }), true);
  assert.equal(queryAsksMore({ filters: { status: 'open' } }), true);
  assert.equal(queryAsksMore({ sort: { field: 'name', direction: 'ascending' } }), true);
});

test('the automatic peers: a side to a page is enabled, a missing side disabled, none at all = nothing', async () => {
  const { autoPeersOf } = await import('./collectionPages.ts');
  const memory = new CollectionMemory(memoryStore());
  memory.opened('k', { page: pageOfRows([{ id: 1, n: 'One' }, { id: 2, n: 'Two' }], { page: 0, size: 2, total: 5, labelField: 'n' }), offset: 0, openedId: '2' });
  assert.deepEqual(autoPeersOf(memory.atRecord('/x/2')), { prev: { label: 'One', step: { route: '/x/1', label: 'One' } }, next: { label: '', step: { page: 1, pick: 'first' } } });
  assert.deepEqual(autoPeersOf(memory.atRecord('/x/1'))?.prev, { label: '', step: null });
  memory.opened('single', { page: pageOfRows([{ id: 9 }], { page: 0, size: 10, total: 1 }), offset: 0, openedId: '9' });
  assert.equal(autoPeersOf(memory.atRecord('/y/9')), null);
  assert.equal(autoPeersOf(null), null);
});

test('peeking at a return does not consume it', () => {
  const memory = new CollectionMemory(memoryStore());
  memory.opened('k', { page: pageOfRows(rows, { page: 0, size: 3 }), offset: 5, openedId: '1' });
  assert.equal(memory.peekReturn('k')?.offset, 5);
  assert.equal(memory.peekReturn('k')?.offset, 5);
  assert.equal(memory.takeReturn('k')?.offset, 5);
  assert.equal(memory.peekReturn('k'), null);
});

test('with no query to put back (the web, keyed by URL), a record of another page never becomes the row a return focuses', () => {
  const memory = new CollectionMemory(memoryStore());
  const key = collectionKeyOf('/people', 'crud');
  memory.opened(key, { page: pageOfRows(rows, { page: 0, size: 3, total: 6 }), offset: 0, openedId: '3' });
  memory.landed(key, pageOfRows([{ id: 4 }, { id: 5 }, { id: 6 }], { page: 1, size: 3, total: 6 }));
  assert.ok(memory.atRecord('/people/4'));
  // Back shows the URL's page 0: the row opened from it is the one to focus, not 4
  assert.equal(memory.takeReturn(key)?.openedId, '3');
});
