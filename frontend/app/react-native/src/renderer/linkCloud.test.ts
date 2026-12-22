import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cloudColumnsFor, cloudHeading, isInlinePanel, linkCloudView, type LinkCloudMeta } from './linkCloud.ts';

const meta: LinkCloudMeta = {
  inline: true,
  columns: 4,
  label: ' Related ',
  maxPerCategory: 2,
  hideUnpopulatedToggle: true,
  categories: [
    {
      title: 'Activity',
      actions: [
        { label: 'Changes', actionId: 'changes' },
        { label: 'Notes', actionId: 'notes', count: 3 },
        { label: 'Tasks', actionId: 'tasks' },
      ],
    },
    { title: 'Billing', actions: [{ label: 'Payments', actionId: 'payments', populated: true, parameters: { id: 7 } }, { label: 'Refunds', actionId: 'refunds', disabled: true }] },
    { title: 'Archive', actions: [{ label: 'Old orders', actionId: 'old' }] },
    { title: 'Nothing', actions: [] },
  ],
};

test('populated links first (a count implies it) with their count, cut at maxPerCategory, empty blocks out', () => {
  const blocks = linkCloudView(meta);
  assert.deepEqual(blocks.map((b) => b.title), ['Activity', 'Billing', 'Archive']);
  assert.deepEqual(blocks[0].links.map((l) => [l.label, l.countText, l.populated]), [['Notes', '3', true], ['Changes', '', false]]);
  assert.equal(blocks[0].links[0].a11yLabel, 'Notes (3)');
  assert.equal(blocks[0].hiddenCount, 1);
  assert.equal(blocks[0].moreLabel, 'Show more (1)');
  assert.deepEqual(blocks[1].links[0].parameters, { id: 7 });
  assert.equal(blocks[1].links[1].disabled, true);
  assert.equal(linkCloudView(meta, { expanded: new Set([0]) })[0].links.length, 3);
});

test('"Hide empty" drops the empty links and the blocks they leave empty', () => {
  const blocks = linkCloudView(meta, { hideEmpty: true });
  assert.deepEqual(blocks.map((b) => b.title), ['Activity', 'Billing']);
  assert.deepEqual(blocks[0].links.map((l) => l.label), ['Notes']);
  assert.equal(blocks[0].hiddenCount, 0);
});

test('columns: the asked-for ones (3 by default), fewer on a narrow screen, never 0', () => {
  assert.equal(cloudColumnsFor(meta), 4);
  assert.equal(cloudColumnsFor({}), 3);
  assert.equal(cloudColumnsFor(meta, 1200), 4);
  assert.equal(cloudColumnsFor(meta, 400), 2);
  assert.equal(cloudColumnsFor(meta, 100), 1);
});

test('heading and the inline switch', () => {
  assert.equal(cloudHeading(meta), 'Related');
  assert.equal(cloudHeading({}), '');
  assert.equal(isInlinePanel(meta as Record<string, unknown>), true);
  assert.equal(isInlinePanel({ label: 'Actions' }), false);
});
