import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  accordionLook, drawerSheetLook, drawsNothing, tabLayoutLook, filterSwitcherOptions, foldoutSummaryOf, pageHeaderExtrasOf, heroToneColors, HERO_TONES, overlayContentWithData, overlayIdOf,
  showsPreSearch, switcherCurrentLabel, switcherOf, switcherPick, upsertOverlay, withOverlayState, type RecordSwitcher,
} from './patternGaps.ts';
import { cssLengthPx, gridTrackSizes, orderByAreas, responsiveColumns } from './wireWidgets.ts';

const switcher: RecordSwitcher = {
  options: [
    { value: 'h1', label: 'Hotel Málaga', description: 'Costa del Sol' },
    { value: 'h2', label: 'Hotel Palma', description: 'Mallorca' },
    { value: 'h3', label: 'Mirador Plaza', description: 'Madrid centro' },
  ],
  value: 'h2',
  type: 'context',
  label: 'Hotel',
  searchable: true,
  disabled: false,
  actionId: '_switchRecord',
};

// ── A2 switcher ──────────────────────────────────────────────────────────────────────────

test('switcherOf: only a switcher with options is drawn', () => {
  assert.equal(switcherOf({}), null);
  assert.equal(switcherOf({ switcher: null }), null);
  assert.equal(switcherOf({ switcher: { options: [] } }), null);
  assert.equal(switcherOf({ switcher })?.value, 'h2');
});

test('the closed selector shows the current value label, falling back to the raw value', () => {
  assert.equal(switcherCurrentLabel(switcher), 'Hotel Palma');
  assert.equal(switcherCurrentLabel({ ...switcher, value: 'zz' }), 'zz');
});

test('filtering is case/accent-insensitive, over label and description, every word must match', () => {
  const labels = (q: string) => filterSwitcherOptions(switcher.options!, q).map((o) => o.label);
  assert.deepEqual(labels(''), ['Hotel Málaga', 'Hotel Palma', 'Mirador Plaza']);
  assert.deepEqual(labels('malaga'), ['Hotel Málaga']);
  assert.deepEqual(labels('HOTEL mallorca'), ['Hotel Palma']);
  assert.deepEqual(labels('madrid'), ['Mirador Plaza']);
  assert.deepEqual(labels('nowhere'), []);
});

test('picking another entry dispatches the action with {_record}; same value or disabled does nothing', () => {
  assert.deepEqual(switcherPick(switcher, 'h3'), { actionId: '_switchRecord', parameters: { _record: 'h3' } });
  assert.equal(switcherPick(switcher, 'h2'), null);
  assert.equal(switcherPick({ ...switcher, disabled: true }, 'h3'), null);
  assert.equal(switcherPick({ ...switcher, actionId: null }, 'h1')?.actionId, '_switchRecord');
});

// ── A3 hero tone ─────────────────────────────────────────────────────────────────────────

test('hero tones map to the shared dark palette with light ink; unknown/null → default look', () => {
  assert.deepEqual(heroToneColors('ocean'), { background: '#1f4e79', title: '#ffffff', subtitle: 'rgba(255,255,255,.85)' });
  assert.equal(heroToneColors('Sienna')?.background, '#7a4a2e');
  assert.equal(heroToneColors(null), null);
  assert.equal(heroToneColors('auto'), null);
  assert.equal(heroToneColors('chartreuse'), null);
  assert.deepEqual(Object.keys(HERO_TONES), ['ocean', 'pine', 'lilac', 'teal', 'rose', 'pebble', 'slate', 'plum', 'sienna']);
});

// ── A4 foldout summary ───────────────────────────────────────────────────────────────────

test('the summary-N slot is found beside overview and panel-N', () => {
  const kids = [{ slot: 'overview' }, { slot: 'panel-0' }, { slot: 'summary-0', id: 's0' }, { slot: 'panel-1' }];
  assert.equal((foldoutSummaryOf(kids, 0) as { id: string }).id, 's0');
  assert.equal(foldoutSummaryOf(kids, 1), undefined);
});

// ── A5 pre-search ────────────────────────────────────────────────────────────────────────

test('pre-search shows until the first search answers, then never again', () => {
  const pre = [{ metadata: { type: 'Text' } }];
  assert.equal(showsPreSearch(pre, false), true);
  assert.equal(showsPreSearch(pre, true), false);
  assert.equal(showsPreSearch(null, false), false);
  assert.equal(showsPreSearch([], false), false);
});

// ── overlays: same Drawer.id refreshes in place ──────────────────────────────────────────

const drawer = (id: string | null, marker: string) => ({ id: 'fieldId', metadata: { type: 'Drawer', id, marker } });

test('an Add with the id of an open overlay replaces it in place (no duplicate)', () => {
  let stack = upsertOverlay([], { component: drawer('crud-edit-drawer', 'row 1'), revision: 0 });
  stack = upsertOverlay(stack, { component: drawer('crud-edit-drawer', 'row 2'), revision: 0 });
  assert.equal(stack.length, 1);
  assert.equal((stack[0]!.component as ReturnType<typeof drawer>).metadata.marker, 'row 2');
  assert.equal(stack[0]!.revision, 1);
});

test('different or missing overlay ids stack (the shared wrapper id is not an identity)', () => {
  let stack = upsertOverlay([], { component: drawer('a', '1'), revision: 0 });
  stack = upsertOverlay(stack, { component: drawer('b', '2'), revision: 0 });
  stack = upsertOverlay(stack, { component: drawer(null, '3'), revision: 0 });
  stack = upsertOverlay(stack, { component: drawer(null, '4'), revision: 0 });
  assert.equal(stack.length, 4);
  assert.equal(overlayIdOf(drawer(null, 'x')), '');
});

test('refreshing an overlay under another keeps the stack order', () => {
  let stack = upsertOverlay([], { component: drawer('a', '1'), revision: 0 });
  stack = upsertOverlay(stack, { component: drawer('b', '2'), revision: 0 });
  stack = upsertOverlay(stack, { component: drawer('a', '1b'), revision: 0 });
  assert.deepEqual(stack.map((o) => overlayIdOf(o.component)), ['a', 'b']);
});

test('the overlay initialData seeds its content, over the content own initialData', () => {
  const content = { type: 'ServerSide', initialData: { name: 'old', keep: 1 } };
  assert.deepEqual(
    (overlayContentWithData({ content, initialData: { name: 'typed' } }) as { initialData: unknown }).initialData,
    { name: 'typed', keep: 1 },
  );
  assert.equal(overlayContentWithData({ content }), content);
  assert.equal(overlayContentWithData({}), null);
});

// ── ResponsiveGrid (GeneralOverview info slot / DataManagement docked panel) ─────────────

test('rem stackBelow is honoured: 48rem stacks a phone and a small tablet, not a large one', () => {
  assert.equal(cssLengthPx('48rem'), 768);
  assert.equal(responsiveColumns('1fr 20rem', 390, '48rem'), 1);
  assert.equal(responsiveColumns('1fr 20rem', 700, '48rem'), 1);
  assert.equal(responsiveColumns('1fr 20rem', 1024, '48rem'), 2);
});

test('simple track lists become flex sizes; fancy ones fall back', () => {
  assert.deepEqual(gridTrackSizes('1fr 22rem'), [{ fr: 1 }, { px: 352 }]);
  assert.equal(gridTrackSizes('repeat(2, 1fr)'), null);
  assert.equal(gridTrackSizes(''), null);
});

test('a promoted info slot (listed first to stack on top) goes back to its area when wide', () => {
  const kids = [{ slot: 'info', n: 'I' }, { slot: 'main', n: 'M' }];
  assert.deepEqual(orderByAreas('"main info"', kids)?.map((k) => k.n), ['M', 'I']);
  assert.deepEqual(orderByAreas('main info', kids)?.map((k) => k.n), ['M', 'I']);
  assert.equal(orderByAreas('"main info" "foot foot"', [{ slot: 'main' }]), null);
  assert.equal(orderByAreas(null, kids), null);
});

test('the page header extras: overline, a placeholder only while untitled, timestamp, peer links', () => {
  const extras = pageHeaderExtrasOf({
    overline: 'Requisitions', titlePlaceholder: 'New booking…', timestamp: 'Last updated 2026-07-20',
    peerNav: { prevLabel: 'Record 1', prevRoute: '/records/1', nextLabel: 'Record 3', nextRoute: null },
  }, '');
  assert.equal(extras.overline, 'Requisitions');
  assert.equal(extras.placeholder, 'New booking…');
  assert.equal(extras.timestamp, 'Last updated 2026-07-20');
  assert.deepEqual(extras.peers, { prev: { label: 'Record 1', route: '/records/1' }, next: { label: 'Record 3', route: null } });
  assert.equal(pageHeaderExtrasOf({ titlePlaceholder: 'New booking…' }, 'Booking 7').placeholder, '');
  assert.equal(pageHeaderExtrasOf({}, 'x').peers, null);
  // the first record: no previous one, but its arrow is still drawn (disabled)
  assert.deepEqual(pageHeaderExtrasOf({ peerNav: { nextLabel: 'Record 2', nextRoute: '/records/2' } }, 'x').peers,
    { prev: { label: '', route: null }, next: { label: 'Record 2', route: '/records/2' } });
});

test('a LongTask step updates the open progress dialog it targets, and nothing else', () => {
  const dialog = { component: { metadata: { type: 'Dialog', id: 'p1', initialData: { title: 'Processing', progressText: 'Starting' } } }, revision: 0, state: { title: 'Processing', progressText: 'Starting' } };
  const other = { component: { metadata: { type: 'Drawer', id: 'd1' } }, revision: 0, state: {} };
  const next = withOverlayState([other, dialog], 'p1', { progressValue: 0.2, progressText: 'Step 1 of 5' })!;
  assert.deepEqual(next[1].state, { title: 'Processing', progressText: 'Step 1 of 5', progressValue: 0.2 });
  assert.equal(next[1].revision, 1);
  assert.equal(next[0], other);
  assert.equal(withOverlayState([other, dialog], 'nope', { x: 1 }), null);
  assert.equal(withOverlayState([dialog], '', { x: 1 }), null);
});

test('a drawer`s options shape the bottom sheet', () => {
  assert.deepEqual(drawerSheetLook({}), { minHeight: '50%', maximizable: false, collapsible: false, modeless: false });
  assert.equal(drawerSheetLook({ modeless: true }).minHeight, '35%');
  assert.deepEqual(drawerSheetLook({ size: 'l', maximizable: true, collapsible: true, modeless: true }),
    { minHeight: '70%', maximizable: true, collapsible: true, modeless: true });
  assert.equal(drawerSheetLook({ size: 's' }).minHeight, '35%');
});

test('TabLayout and Accordion variants', () => {
  assert.deepEqual(tabLayoutLook('bordered'), { bordered: true, small: false, minimal: false, centered: false });
  assert.deepEqual(tabLayoutLook('small minimal'), { bordered: false, small: true, minimal: true, centered: false });
  assert.deepEqual(tabLayoutLook(null), { bordered: false, small: false, minimal: false, centered: false });
  assert.deepEqual(accordionLook('filled'), { filled: true, small: false });
});

test('nodes that draw nothing: an untyped empty wrapper, containers of such; a Div with text draws', () => {
  assert.equal(drawsNothing({ type: 'ClientSide', children: [] }), true);
  assert.equal(drawsNothing({ metadata: { type: 'VerticalLayout' }, children: [{ type: 'ClientSide', children: [] }] }), true);
  assert.equal(drawsNothing({ metadata: { type: 'Div', content: 'Hello' }, children: [] }), false);
  assert.equal(drawsNothing({ metadata: { type: 'Text', text: '' } }), false);
});
