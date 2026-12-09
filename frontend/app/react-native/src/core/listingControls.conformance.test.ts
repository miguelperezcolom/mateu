import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  PAGE_SIZE_FALLBACK, PAGE_SIZE_MAX, STANDARD_PAGE_SIZES,
  declaredPageSizeIn, effectivePageSize, pageSizeOptions, pageSizeUrlParam, splitFilters,
} from './listingControls.ts';

// The listing-controls corpus (conformance/client/listing-controls.json) — the same file libs/mateu,
// Redwood and IntelliJ run; this module also serves the React web renderers (Primer, UI5, SLDS).

type Dict = Record<string, unknown>;
const corpus = JSON.parse(readFileSync(
  fileURLToPath(new URL('../../../../../conformance/client/listing-controls.json', import.meta.url)), 'utf8',
)) as {
  pageSize: {
    fallback: number; max: number; standardOptions: number[];
    effective: { name: string; asked?: number; url?: string; declared?: number; served?: number; expected: number }[];
    options: { declared?: number; current?: number; expected: number[] }[];
    urlParam: { size: number; declared?: number; expected: string | null }[];
  };
  quickFilters: { cases: { name: string; filters: Dict[]; state: Dict; inline: string[]; inlineKeys?: string[]; panel: string[]; chips: string[] }[] };
};

test('listing controls: the constants', () => {
  assert.equal(PAGE_SIZE_FALLBACK, corpus.pageSize.fallback);
  assert.equal(PAGE_SIZE_MAX, corpus.pageSize.max);
  assert.deepEqual([...STANDARD_PAGE_SIZES], corpus.pageSize.standardOptions);
});

for (const c of corpus.pageSize.effective) {
  test(`page size: ${c.name}`, () => {
    assert.equal(effectivePageSize({ asked: c.asked, url: c.url, declared: c.declared, served: c.served }), c.expected);
  });
}

corpus.pageSize.options.forEach((c, i) => {
  test(`page size options #${i + 1}`, () => assert.deepEqual(pageSizeOptions(c.declared, c.current), c.expected));
});

corpus.pageSize.urlParam.forEach((c, i) => {
  test(`page size url param #${i + 1}`, () => assert.equal(pageSizeUrlParam(c.size, c.declared), c.expected));
});

const ids = (fs: Dict[]) => fs.map((f) => String(f['fieldId']));
for (const c of corpus.quickFilters.cases) {
  test(`quick filters: ${c.name}`, () => {
    const split = splitFilters(c.filters, c.state);
    assert.deepEqual(ids(split.inline), c.inline);
    assert.deepEqual(ids(split.panel), c.panel);
    assert.deepEqual(ids(split.chips), c.chips);
    if (c.inlineKeys) assert.deepEqual(split.inlineKeys, c.inlineKeys);
  });
}

test('the declared page size is found in the answer\'s tree', () => {
  assert.equal(declaredPageSizeIn({ children: [{ metadata: { type: 'Form' }, children: [{ metadata: { type: 'Crud', pageSize: 50 } }] }] }), 50);
  assert.equal(declaredPageSizeIn({ metadata: { type: 'Crud', pageSize: 0 } }), null);
});
