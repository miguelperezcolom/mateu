import { test, expect, type Page } from '@playwright/test';
import { rendererOf, skipKnownGaps } from '../ux/renderers';

// a renderer's known, NAMED gaps (tests/ux/renderers.ts) are known failures there, never silently skipped
test.beforeEach(({}, testInfo) => skipKnownGaps(testInfo));

/** The React renderers (web): how a page is put together — its title, its tiles, its notices. */
const REACT = /^ux-(primer|slds|ui5)$/;
const only = (projects: RegExp) => test.skip(!projects.test(test.info().project.name), 'another design system');
const open = (page: Page, path: string) => rendererOf(test.info()).open(page, new URL(path, test.info().project.use.baseURL!).toString());

test('a dashboard shows its title', async ({ page }) => {
  only(REACT);
  await open(page, '/dashboard-grid');
  await expect(page.getByRole('heading', { name: 'Ops dashboard' }).filter({ visible: true })).toHaveCount(1);
});

for (const width of [390, 1280]) {
  test(`a dashboard's band and its lone tile take the whole row at ${width}`, async ({ page }) => {
    only(REACT);
    await page.setViewportSize({ width, height: 900 });
    await open(page, '/dashboard-grid');
    const grid = page.locator('.mateu-tile-grid');
    await expect(grid).toBeVisible();
    const missing = await grid.evaluate((el) => Array.from(el.children, (c) => Math.round(el.getBoundingClientRect().width - c.getBoundingClientRect().width)));
    expect(missing).toEqual([0, 0]);
  });
}

for (const width of [320, 390]) {
  test(`the field to correct is not under its validation notice at ${width}`, async ({ page }) => {
    only(/^ux-slds$/);
    await page.setViewportSize({ width, height: 844 });
    await open(page, '/wizard');
    await page.getByRole('button', { name: 'Next' }).click();
    const field = page.getByRole('textbox', { name: /Name/ }).first();
    await expect(field).toBeFocused();
    await expect(page.locator('.mateu-toasts')).toBeVisible();
    const reached = await field.evaluate((el) => {
      const r = el.getBoundingClientRect();
      return [0.1, 0.5, 0.9].map((x) => document.elementFromPoint(r.left + r.width * x, r.top + r.height / 2) === el);
    });
    expect(reached).toEqual([true, true, true]);
  });
}

test('a validation notice goes with the step it was about', async ({ page }) => {
  only(REACT);
  await open(page, '/wizard');
  await page.getByRole('button', { name: 'Next' }).click();
  const notice = page.getByText('There are validation errors').filter({ visible: true });
  await expect(notice.first()).toBeVisible();
  await page.getByRole('textbox', { name: /Name/ }).first().click();
  await page.keyboard.type('Ada');
  await page.getByRole('textbox', { name: /Email/ }).first().click();
  await page.keyboard.type('ada@example.com');
  await page.keyboard.press('Tab');
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(page.getByRole('textbox', { name: /Street/ }).first()).toBeVisible();
  // well before its own lifetime would have taken it away
  await expect(notice).toHaveCount(0, { timeout: 700 });
});

test('a listing with nothing to filter by has no header to collapse or pin', async ({ page }) => {
  only(/^ux-ui5$/);
  await open(page, '/result-views');
  await expect(page.getByRole('button', { name: 'Columns' }).first()).toBeVisible();
  await expect(page.locator('ui5-dynamic-page-header')).toHaveCount(0);
  await expect(page.locator('ui5-dynamic-page').first().getByRole('button', { name: /pin|collapse|expand/i }).filter({ visible: true })).toHaveCount(0);
});

test('a listing\'s toolbar stays inside a phone\'s width', async ({ page }) => {
  only(REACT);
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, '/full-crud');
  const columns = page.getByRole('button', { name: 'Columns' }).first();
  await expect(columns).toBeVisible();
  const box = (await columns.boundingBox())!;
  expect(box.x + box.width).toBeLessThanOrEqual(390 - 8);
});

test('the headings of a listing stand over their values', async ({ page }) => {
  only(/^ux-slds$/);
  await open(page, '/full-crud');
  const offsets = await page.locator('table').first().evaluate((table) => {
    const start = (cell: Element) => {
      const range = document.createRange();
      const text = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT, (n) => (n.parentElement!.closest('.slds-assistive-text') || !n.textContent!.trim() ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT)).nextNode();
      const box = cell.querySelector('.slds-checkbox_faux');
      if (box) return box.getBoundingClientRect().left;
      range.selectNodeContents(text!);
      return range.getBoundingClientRect().left;
    };
    const [head, row] = [table.querySelector('thead tr')!, table.querySelector('tbody tr')!];
    // the selection column and the first two text columns
    return [0, 1].map((i) => Math.abs(start(head.children[i]!) - start(row.children[i]!)));
  });
  for (const o of offsets) expect(o).toBeLessThanOrEqual(1);
});

test('a bare button reads on the page\'s grey, also under the pointer and with the focus', async ({ page }) => {
  only(/^ux-slds$/);
  await open(page, '/full-crud/new');
  const cancel = page.getByRole('button', { name: 'Cancel' }).first();
  const contrast = () => cancel.evaluate((el) => {
    const lum = (c: string) => {
      const [r, g, b] = c.match(/[\d.]+/g)!.slice(0, 3).map((v) => { const x = Number(v) / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; });
      return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
    };
    const a = lum(getComputedStyle(el).color), b = lum('rgb(243, 243, 243)');
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  });
  expect(await contrast()).toBeGreaterThanOrEqual(4.5);
  await cancel.hover();
  await expect.poll(contrast).toBeGreaterThanOrEqual(4.5);
  await cancel.focus();
  expect(await contrast()).toBeGreaterThanOrEqual(4.5);
});

test('a record\'s form is centred under its full-width header', async ({ page }) => {
  only(REACT);
  await page.setViewportSize({ width: 1920, height: 1000 });
  await open(page, '/full-crud/new');
  const body = page.locator('.mateu-view[data-record-body] .mateu-page-body').first();
  await expect(body).toBeVisible();
  const [left, right, spare] = await body.evaluate((el) => {
    const o = el.getBoundingClientRect(), i = el.firstElementChild!.getBoundingClientRect();
    return [i.left - o.left, o.right - i.right, o.width - i.width];
  });
  expect(spare).toBeGreaterThan(100);
  expect(Math.abs(left! - right!)).toBeLessThanOrEqual(1);
});

test('a listing opened without an app around it keeps the page\'s gutter', async ({ page }) => {
  only(REACT);
  await page.setViewportSize({ width: 1280, height: 800 });
  await open(page, '/full-crud');
  const table = page.locator('table, ui5-table').first();
  await expect(table).toBeVisible();
  const box = (await table.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(12);
  expect(1280 - box.x - box.width).toBeGreaterThanOrEqual(12);
});

test('a list view\'s table is joined to its header, a centred column\'s heading is centred', async ({ page }) => {
  only(/^ux-slds$/);
  await open(page, '/full-crud');
  await expect(page.locator('table')).toBeVisible();
  const [gap, heading, value] = await page.evaluate(() => {
    const box = (s: string) => document.querySelector(s)!.getBoundingClientRect();
    const middle = (r: DOMRect) => r.left + r.width / 2;
    const label = document.querySelector('thead tr')!.lastElementChild!.querySelector('.slds-truncate')!;
    const text = document.createRange();
    text.selectNodeContents(label);
    return [box('table').top - box('.mateu-page-header').bottom, middle(text.getBoundingClientRect()), middle(document.querySelector('tbody tr')!.lastElementChild!.getBoundingClientRect())];
  });
  expect(gap).toBeLessThanOrEqual(1);
  expect(Math.abs(heading! - value!)).toBeLessThanOrEqual(12);
});

test('a matrix fills the width of its card', async ({ page }) => {
  only(REACT);
  await page.setViewportSize({ width: 1280, height: 800 });
  await open(page, '/matrix-layers');
  const spare = await page.locator('.mv-matrix').first().evaluate((el) => el.clientWidth - el.querySelector('table')!.getBoundingClientRect().width);
  expect(spare).toBeLessThanOrEqual(2);
});

test('the focused field says its own error, and the floorplan is edge to edge', async ({ page }) => {
  only(/^ux-ui5$/);
  await open(page, '/wizard');
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(page.getByText('Cannot be empty').first()).toBeVisible();
  await expect(page.locator('ui5-input').first().locator('[slot=valueStateMessage]')).toHaveText('Cannot be empty');
  await open(page, '/dashboard-grid');
  expect((await page.locator('ui5-dynamic-page').first().boundingBox())!.x).toBe(0);
});

test('on a phone, cards keep a gutter and a listing\'s actions do not touch', async ({ page }) => {
  only(/^ux-ui5$/);
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, '/full-crud/new');
  await expect(page.getByRole('textbox', { name: /Title/ }).first()).toBeVisible();
  expect((await page.locator('.mateu-page-body').first().boundingBox())!.x).toBeGreaterThanOrEqual(12);
  await open(page, '/full-crud');
  const x = await page.locator('.mateu-listing-actions ui5-button').evaluateAll((els) => els.map((e) => e.getBoundingClientRect()).filter((r) => r.width).map((r) => [r.left, r.right]));
  for (let i = 1; i < x.length; i++) expect(x[i]![0]! - x[i - 1]![1]!).toBeGreaterThanOrEqual(6);
});

test('a table that goes on to the right says so until its end', async ({ page }) => {
  only(/^ux-(primer|slds)$/);
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, '/full-crud');
  const edge = () => page.locator('.mateu-table-frame').evaluate((e) => getComputedStyle(e, '::after').opacity);
  await expect(page.locator('table')).toBeVisible();
  await expect.poll(edge).toBe('1');
  await page.locator('table').evaluate((t) => { let e = t.parentElement!; while (e.scrollWidth <= e.clientWidth + 1) e = e.parentElement!; e.scrollLeft = 9999; });
  await expect.poll(edge).toBe('0');
  await page.setViewportSize({ width: 1280, height: 844 });
  await expect.poll(edge).toBe('0');
});

test('an unselected layer has no room for the tick, a selected one has it apart from its name', async ({ page }) => {
  only(REACT);
  await open(page, '/matrix-layers');
  const gaps = await page.locator('.mv-matrix-layer').evaluateAll((els) => els.map((e) => {
    const text = document.createRange();
    text.selectNode(e.lastChild!);
    const [t, b, tick] = [text.getBoundingClientRect(), e.getBoundingClientRect(), e.querySelector('.mv-matrix-layer-check')];
    const ink = document.createRange();
    if (tick) ink.selectNodeContents(tick);
    return { on: e.getAttribute('aria-pressed') === 'true', side: Math.abs((t.left - b.left) - (b.right - t.right)), tick: tick ? t.left - ink.getBoundingClientRect().right : 0 };
  }));
  for (const g of gaps) if (g.on) expect(g.tick).toBeGreaterThanOrEqual(3); else expect(g.side).toBeLessThanOrEqual(1);
});

test('the wizard\'s bar says its step once', async ({ page }) => {
  only(/^ux-ui5$/);
  await open(page, '/wizard');
  await expect(page.locator('ui5-progress-indicator [part], ui5-progress-indicator').first()).toBeVisible();
  await expect.poll(() => page.locator('ui5-progress-indicator').evaluate((e) => (e.shadowRoot!.textContent ?? '').trim())).toBe('');
});

test('a list report names itself once and its toolbar lies on its table', async ({ page }) => {
  only(/^ux-ui5$/);
  await open(page, '/full-crud');
  await expect(page.locator('ui5-table')).toBeVisible();
  await expect(page.locator('ui5-title').filter({ hasText: 'Full crud', visible: true })).toHaveCount(1);
  await expect(page.locator('.mateu-listing-toolbar ui5-title')).toHaveText('Items (3)');
  const gap = await page.evaluate(() => document.querySelector('ui5-table')!.getBoundingClientRect().top - document.querySelector('.mateu-listing-toolbar')!.getBoundingClientRect().bottom);
  expect(Math.abs(gap)).toBeLessThanOrEqual(1);
});

test('a yes/no column is clear of the figures before it, its mark under its heading', async ({ page }) => {
  only(/^ux-primer$/);
  await open(page, '/full-crud');
  await expect(page.locator('table')).toBeVisible();
  const [heading, mark, figures] = await page.evaluate(() => {
    const ink = (row: string, back: number) => { const c = document.querySelector(row)!.children; const e = c[c.length - back]!; const r = document.createRange(); r.selectNodeContents(e.querySelector('.mateu-cell-centered') ?? e); return r.getBoundingClientRect(); };
    const h = ink('thead tr', 1), v = document.querySelector('tbody tr')!.lastElementChild!.querySelector('.mateu-cell-centered')!.getBoundingClientRect();
    return [h, v, ink('thead tr', 2)].map((r) => ({ left: r.left, right: r.right, middle: r.left + r.width / 2 }));
  });
  expect(Math.abs(heading!.middle - mark!.middle)).toBeLessThanOrEqual(2);
  expect(heading!.left - figures!.right).toBeGreaterThanOrEqual(32);
});

test('a long text has room for three lines, about the same in every design system', async ({ page }) => {
  only(REACT);
  await open(page, '/full-crud/new');
  const box = (await page.locator('textarea, ui5-textarea').first().boundingBox())!;
  expect(box.height).toBeGreaterThanOrEqual(60);
  expect(box.height).toBeLessThanOrEqual(90);
});

test('a date edited in the listing shows whole on a phone', async ({ page }) => {
  only(REACT);
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, '/inline-books');
  await expect(page.getByRole('row').nth(1)).toBeVisible();
  const widths = await page.evaluate(() => {
    const found: number[] = [];
    const walk = (root: Document | ShadowRoot) => root.querySelectorAll('*').forEach((e) => {
      if (e instanceof HTMLInputElement && /^(19|20)\d\d-/.test(e.value)) found.push(e.getBoundingClientRect().width - (e.scrollWidth - e.clientWidth));
      if (e.shadowRoot) walk(e.shadowRoot);
    });
    walk(document);
    return found;
  });
  expect(widths.length).toBeGreaterThan(0);
  // room for "1937-09-21" (a date in 14 px takes about 75)
  expect(Math.min(...widths)).toBeGreaterThanOrEqual(75);
});
