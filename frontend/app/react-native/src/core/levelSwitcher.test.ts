import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CollectionMemory, memoryStore, pageOfRows } from './collectionMemory.ts';
import { fetchPageRows, searchLevelSiblings, type PageFetchDeps } from './collectionPages.ts';
import { crumbIndexOfLevel, LevelRecents, levelSwitcherEntries, recentOfPage, type SwitchLevel } from './levelSwitcher.ts';
import { ALL_LEVEL_SWITCHER_TEXTS, levelSwitcherTexts } from './levelSwitcherTexts.ts';
import { CHROME_LANGUAGES } from './chromeLanguage.ts';

const trail: SwitchLevel[] = [
  { route: '/customers', kind: 'collection' },
  { route: '/customers/acme', kind: 'record', label: 'ACME Corp' },
  { route: '/customers/acme/orders', kind: 'collection' },
];

test('a trail level is drawn as its crumb; the menu path in place of the first level counts', () => {
  // no menu path: crumbs = levels
  assert.equal(crumbIndexOfLevel(3, 3, 1), 1);
  // the menu path (Sales › Customers) replaced level 0: one crumb more
  assert.equal(crumbIndexOfLevel(3, 4, 0), 1);
  assert.equal(crumbIndexOfLevel(3, 4, 1), 2);
  assert.equal(crumbIndexOfLevel(3, 0, 1), -1);
  assert.equal(crumbIndexOfLevel(3, 3, 5), -1);
});

test('a record page is a recent of its level, named by its label else the page title', () => {
  assert.equal(recentOfPage(trail, 'Orders'), null);
  assert.deepEqual(recentOfPage(trail.slice(0, 2), 'ignored'), { key: '/customers', route: '/customers/acme', label: 'ACME Corp' });
  assert.deepEqual(recentOfPage([{ route: '/customers', kind: 'collection' }, { route: '/customers/globex', kind: 'record' }], 'Globex Inc'),
    { key: '/customers', route: '/customers/globex', label: 'Globex Inc' });
  // a level with siblings of its own counts whatever its kind
  assert.equal(recentOfPage([{ route: '/r', siblings: [{ route: '/r?x=1' }] }], '')?.route, '/r');
  assert.equal(recentOfPage([], 'x'), null);
});

test('the recents of a level: newest first, kept per level key, the least touched level dropped past 30', () => {
  const recents = new LevelRecents(memoryStore());
  recents.note('/customers', '/customers/acme', 'ACME Corp');
  recents.note('/customers', '/customers/globex', 'Globex Inc');
  recents.note('/customers', '/customers/acme', 'ACME Corp');
  assert.deepEqual(recents.of('/customers'), [{ route: '/customers/acme', label: 'ACME Corp' }, { route: '/customers/globex', label: 'Globex Inc' }]);
  for (let i = 0; i < 30; i++) recents.note(`/l${i}`, `/l${i}/1`, null);
  assert.deepEqual(recents.of('/customers'), []);
  assert.equal(recents.of('/l29').length, 1);
});

test('the list: remembered siblings and recents; a search answer shown as it came, before the recents it matches', () => {
  const page = pageOfRows([{ id: 'acme', name: 'ACME Corp' }, { id: 'globex', name: 'Globex Inc' }], { page: 0, size: 10, labelField: 'name' });
  const recents = [{ route: '/customers/initech', label: 'Initech' }];
  const local = levelSwitcherEntries({ trail, index: 1, page, recents });
  assert.deepEqual(local.map((e) => [e.text, e.current, e.recent]), [['ACME Corp', true, false], ['Globex Inc', false, false], ['Initech', false, true]]);
  assert.deepEqual(levelSwitcherEntries({ trail, index: 1, page, recents, query: 'glo' }).map((e) => e.text), ['Globex Inc']);
  const searched = levelSwitcherEntries({ trail, index: 1, page, recents, query: 'ini', searched: [{ route: '/customers/umbrella', label: 'Umbrella', id: 'umbrella' }] });
  assert.deepEqual(searched.map((e) => e.text), ['Umbrella', 'Initech']);
});

test('the collection a trail level was reached from is found without touching the memory', () => {
  const memory = new CollectionMemory(memoryStore());
  memory.opened('customers', { page: pageOfRows([{ id: 'acme' }, { id: 'globex' }], { page: 0, size: 10 }), offset: 0, openedId: 'acme' });
  const before = memory.get('customers');
  assert.equal(memory.recordIn('/customers/globex')?.key, 'customers');
  assert.deepEqual(memory.get('customers'), before);
  assert.equal(memory.recordIn('/suppliers/1'), null);
});

test('the switcher search asks page 0 of the collection WITH the text: server search and REST source', async () => {
  const sent: Record<string, unknown>[] = [];
  const asked: Record<string, unknown>[] = [];
  const deps: PageFetchDeps = {
    runAction: async (rq) => {
      sent.push(rq);
      return { fragments: [{ data: { crud: { page: { content: [{ id: 'globex', name: 'Globex Inc' }], totalElements: 1 } } } }] };
    },
    fetchJson: async (_s, state) => {
      asked.push(state);
      return { items: [{ id: 'acme', name: 'ACME' }, { id: 'globex', name: 'Globex' }] };
    },
    sources: { resolve: (s) => s, pathOfField: (_s, f) => f },
  };
  const server = { kind: 'server' as const, route: '/customers', consumedRoute: '', serverSideType: 'x.C', initiatorComponentId: 'ux', componentState: { searchText: '', page: 3, size: 10 }, listingId: 'crud' };
  const found = await searchLevelSiblings({ replay: server, routing: null, labelField: 'name' }, '/customers/acme', 'glo', deps);
  assert.deepEqual(found, [{ route: '/customers/globex', label: 'Globex Inc', id: 'globex' }]);
  assert.deepEqual(sent[0]['componentState'], { searchText: 'glo', page: 0, size: 10, crud_selected_items: [] });
  assert.deepEqual((sent[0]['parameters'] as Record<string, unknown>)['_searchState'], { searchText: 'glo', page: 0, size: 10 });
  // a REST source fetched whole: the text in the state its url reads, and the page cut here by it
  const rest = { kind: 'rest' as const, source: { url: '/c', itemsPath: 'items' }, state: { searchText: '' }, columnIds: ['id', 'name'], pageSize: 10 };
  const whole = await fetchPageRows(rest, 0, deps, 'glob');
  assert.equal(asked[0]['searchText'], 'glob');
  assert.deepEqual(whole?.rows, [{ id: 'globex', name: 'Globex' }]);
  // no replay: nothing can be asked
  assert.equal(await searchLevelSiblings({ replay: null, routing: null, labelField: null }, '/customers/acme', 'x', deps), null);
});

test('every chrome language has the switcher texts, and they are its own', () => {
  assert.deepEqual(Object.keys(ALL_LEVEL_SWITCHER_TEXTS).sort(), [...CHROME_LANGUAGES].sort());
  for (const lang of CHROME_LANGUAGES) {
    const t = ALL_LEVEL_SWITCHER_TEXTS[lang];
    assert.ok(t.switchLevel('X').includes('X') && t.findRecord && t.recentRecords && t.noRecordMatches, lang);
    if (lang !== 'en') assert.notEqual(t.noRecordMatches, ALL_LEVEL_SWITCHER_TEXTS.en.noRecordMatches, lang);
  }
  assert.equal(levelSwitcherTexts('en').switchLevel('ACME Corp'), 'Switch ACME Corp');
  assert.equal(levelSwitcherTexts('de-AT').switchLevel('ACME Corp'), 'ACME Corp wechseln');
});
