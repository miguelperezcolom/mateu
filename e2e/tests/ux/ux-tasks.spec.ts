import { test, expect, type Page } from '@playwright/test';
import { rendererOf, skipKnownGaps } from './renderers';

/**
 * Layer B of the cross-renderer UX suite (design/renderers/cross-renderer-ux-tests.md): tasks as a
 * user describes them — "press New, type the title, save, find it in the list" — resolved ONLY by
 * role + accessible name + visible text, so the same steps run on every renderer. A renderer that
 * cannot do one yet lists it as a named gap in renderers.ts (a known failure, never skipped silently).
 */
test.beforeEach(({}, testInfo) => skipKnownGaps(testInfo));

const field = (page: Page, name: string) =>
  page.getByRole('textbox', { name }).or(page.getByRole('spinbutton', { name })).first();
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name }).first();
const open = async (page: Page, route: string) => {
  const renderer = rendererOf(test.info());
  await renderer.open(page, new URL(route, test.info().project.use.baseURL!).toString());
};
const stamp = () => Date.now().toString(36).slice(-5);

test.describe('ux tasks (any renderer)', () => {
  test('create a record, find it in the listing, open it and change it', async ({ page }) => {
    const title = `Write report ${stamp()}`;
    await open(page, '/full-crud');
    await button(page, /^(New|Create|Add)$/).click();
    await field(page, 'Title').fill(title);
    await field(page, 'Priority').fill('2');
    await button(page, /^(Save|Create)$/).click();
    // back in the listing (or on the record): the new title is on screen
    await expect(page.getByText(title).first()).toBeVisible({ timeout: 15000 });
    await open(page, '/full-crud');
    await page.getByText(title).first().click();
    // the record opens: its title is shown, editable directly or after Edit
    const edit = page.getByRole('button', { name: /^Edit$/ });
    await expect(field(page, 'Title').or(edit).first()).toBeVisible({ timeout: 15000 });
    if (await edit.isVisible()) await edit.click();
    await field(page, 'Title').fill(`${title} (v2)`);
    await button(page, /^Save$/).click();
    await expect(page.getByText(`${title} (v2)`).first()).toBeVisible({ timeout: 15000 });
  });

  test('a required field refuses the save and says why', async ({ page }) => {
    await open(page, '/full-crud');
    await button(page, /^(New|Create|Add)$/).click();
    await expect(field(page, 'Title')).toBeVisible({ timeout: 15000 });
    await button(page, /^(Save|Create)$/).click();
    await expect(page.getByText(/must not be empty|Cannot be empty|Required|validation errors/i).first()).toBeVisible();
  });

  test('the menu reaches a screen and the browser Back returns', async ({ page }) => {
    await open(page, '/shell');
    // a menu entry is whatever the design system makes it — a link, a button inside the menu's
    // navigation landmark, a menu item or a tab — found by its NAME
    const entry = (name: string) => page.getByRole('navigation').getByRole('button', { name, exact: true })
      .or(page.getByRole('navigation').getByRole('link', { name, exact: true }))
      .or(page.getByRole('menuitem', { name, exact: true }))
      .or(page.getByRole('tab', { name, exact: true }))
      .first();
    await expect(entry('Page')).toBeVisible({ timeout: 15000 });
    const urlBefore = page.url();
    await entry('Page').click();
    await expect.poll(() => page.url(), { timeout: 15000 }).not.toBe(urlBefore);
    await page.goBack();
    await expect.poll(() => page.url(), { timeout: 15000 }).toBe(urlBefore);
  });

  test('a two-level menu: the hamburger picks a section, the second-level band reaches its entries', async ({ page }) => {
    // chrome parity: every renderer draws the second level of an @App(HAMBURGER_SECTIONS) menu
    // (Primer was found without it, 2026-12-04)
    await open(page, '/shell-sections');
    // a name given as text is the whole name: the app's own title, "Shell sections", is a button too
    const entry = (name: string | RegExp) => {
      const exact = typeof name === 'string';
      return page.getByRole('menuitem', { name, exact })
        .or(page.getByRole('button', { name, exact }))
        .or(page.getByRole('link', { name, exact }))
        .or(page.getByRole('tab', { name, exact }))
        // a side navigation drawn as a tree (Fiori's)
        .or(page.getByRole('treeitem', { name, exact }))
        .filter({ visible: true })
        .first();
    };
    await entry('Sections').click();
    await entry('Reports').click();
    await expect.poll(() => page.url(), { timeout: 15000 }).toMatch(/\/shell-sections\/reports\/monthly$/);
    // the band holds the section's entries: Archive › Yearly is reachable from it
    await entry(/^Archive/).click();
    // (Fiori's tab bar opens a group's entries as a list in a popover: its items are read by their
    // text — ui5 slots it, so it is no descendant of the item — and clicked on its box)
    const listed = page.getByText('Yearly', { exact: true }).filter({ visible: true });
    await entry('Yearly').or(listed).first().waitFor();
    await ((await entry('Yearly').count()) ? entry('Yearly') : listed.locator('..').first()).click();
    await expect.poll(() => page.url(), { timeout: 15000 }).toMatch(/\/shell-sections\/reports\/archive\/yearly$/);
  });

  test('a listing searches by text', async ({ page }) => {
    // its own two records: other suites sharing the SUT edit and delete the seeded ones
    test.setTimeout(90000); // three loads + two saves (Redwood loads its runtime from Oracle's CDN)
    const tag = stamp();
    for (const title of [`Alpha ${tag}`, `Omega ${tag}`]) {
      await open(page, '/full-crud');
      await button(page, /^(New|Create|Add)$/).click();
      await field(page, 'Title').fill(title);
      await button(page, /^(Save|Create)$/).click();
      await expect(page.getByText(title).first()).toBeVisible({ timeout: 15000 });
    }
    await open(page, '/full-crud');
    await expect(page.getByText(`Omega ${tag}`).first()).toBeVisible({ timeout: 15000 });
    const search = page.getByRole('searchbox').or(page.getByRole('textbox', { name: /search/i })).or(page.getByRole('combobox', { name: /search/i })).first();
    await search.fill(`Alpha ${tag}`);
    await search.press('Enter');
    await expect(page.getByText(`Alpha ${tag}`).first()).toBeVisible();
    await expect(page.getByText(`Omega ${tag}`).filter({ visible: true })).toHaveCount(0, { timeout: 15000 });
  });

  test('a collection-detail page shows the picked item\'s detail', async ({ page }) => {
    await open(page, '/arch/collection-detail');
    // the items are options (Vaadin), buttons (Redwood), rows… — the user picks one by what it says
    const item = page.getByText('Riu Plaza España').first();
    await expect(item).toBeVisible({ timeout: 15000 });
    // before a pick the detail side is the archetype's empty state; a pick replaces it
    await expect(page.getByText('Select an item').filter({ visible: true }).first()).toBeVisible();
    await item.click();
    await expect(page.getByText('Select an item').filter({ visible: true })).toHaveCount(0, { timeout: 15000 });
  });

  // 3.0.22 (owner decision): a record opened from a listing keeps the listing's header — the title
  // and actions stay put going list → record — and its body is never wider than its header.
  test('a record opened from its listing keeps the listing\'s header edges', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await open(page, '/record-shell/tasks');
    const listing = await headerEdges(page, 'Record tasks');
    await page.getByText('Quarterly report', { exact: true }).first().click();
    await expect(page.getByText('EMEA').first()).toBeVisible({ timeout: 15000 });
    await page.waitForTimeout(800);
    const record = await headerEdges(page, 'Quarterly report');
    expect(Math.abs(record.left - listing.left), `left edge: listing ${listing.left}, record ${record.left}`).toBeLessThanOrEqual(2);
    expect(Math.abs(record.right - listing.right), `right edge: listing ${listing.right}, record ${record.right}`).toBeLessThanOrEqual(2);
    const body = await boxOfTexts(page, ['Owner', 'Priority', 'EMEA']);
    expect(body.left, 'the body starts inside the header').toBeGreaterThanOrEqual(record.left - 2);
    expect(body.right, 'the body is never wider than the header').toBeLessThanOrEqual(record.right + 2);
  });
});

/**
 * The header row of the page titled `title`: the closest element (across shadow roots) holding both
 * the title heading and the rightmost action beside it — its left and right edges.
 */
async function headerEdges(page: Page, title: string): Promise<{ left: number; right: number }> {
  await expect(page.getByRole('heading', { name: title }).first()).toBeVisible({ timeout: 15000 });
  return page.evaluate((title) => {
    const all: Element[] = [];
    const walk = (root: Document | ShadowRoot) => {
      for (const el of Array.from(root.querySelectorAll('*'))) {
        all.push(el);
        if ((el as HTMLElement).shadowRoot) walk((el as HTMLElement).shadowRoot!);
      }
    };
    walk(document);
    const visible = (e: Element) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
    const heading = all.find((e) => (/^(H[1-6]|UI5-TITLE)$/.test(e.tagName) || e.getAttribute('role') === 'heading')
      && visible(e) && (e.textContent ?? '').trim() === title)!;
    const h = heading.getBoundingClientRect();
    const middle = (r: DOMRect) => r.top + r.height / 2;
    // the header's actions: beside the title, or on the row above it (Redwood's band puts them
    // beside the «Back to list» link, over the title)
    const actions = all.filter((e) => e.matches('button, vaadin-button, ui5-button, oj-button, [role=button]') && visible(e)
      && middle(e.getBoundingClientRect()) > h.top - 80 && middle(e.getBoundingClientRect()) < h.bottom + 12);
    const last = actions.sort((a, b) => b.getBoundingClientRect().right - a.getBoundingClientRect().right)[0];
    const up = (e: Element): Element | null => (e as HTMLElement).assignedSlot ?? e.parentElement ?? ((e.getRootNode() as ShadowRoot).host ?? null);
    const ancestors = new Set<Element>();
    for (let e: Element | null = heading; e; e = up(e)) ancestors.add(e);
    let row: Element | null = last ?? heading;
    while (row && !ancestors.has(row)) row = up(row);
    const r = (row ?? heading).getBoundingClientRect();
    return { left: Math.round(r.left), right: Math.round(r.right) };
  }, title);
}

/** The box around the given texts (the record's fields). */
async function boxOfTexts(page: Page, texts: string[]): Promise<{ left: number; right: number }> {
  let left = Infinity;
  let right = -Infinity;
  for (const text of texts) {
    const box = await page.getByText(text, { exact: true }).first().boundingBox();
    if (!box) continue;
    left = Math.min(left, box.x);
    right = Math.max(right, box.x + box.width);
  }
  return { left: Math.round(left), right: Math.round(right) };
}

