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

  test('a toolbar menu reaches an action three levels down and runs it', async ({ page }) => {
    // hierarchical actions (design/backoffice-components.md §B): Documents › Print › Formats › A4
    await open(page, '/hierarchical-actions');
    // the whole name, give or take a submenu arrow drawn as an icon-font glyph (vaadin-menu-bar)
    // or the state ui5-menu-item reads after it ("Is Active")
    const named = (name: string) => new RegExp(`^${name}(?:\\s+Is Active)?[\\s\\uE000-\\uF8FF]*$`);
    const item = (name: string) => page.getByRole('menuitem', { name: named(name) })
      .or(page.getByRole('button', { name: named(name) }))
      .filter({ visible: true })
      .first();
    const more = page.getByRole('button', { name: /^More/ }).filter({ visible: true }).first();
    await expect(item('Documents').or(more)).toBeVisible({ timeout: 15000 });
    if (await item('Documents').isVisible()) {
      await item('Documents').click();
      await item('Print').click();
      await item('Formats').click();
    } else {
      // a header that lays out its own actions as a FLAT list (Redwood: Spectra's oj-sp headers take
      // no submenus, so the tree comes as its leaves behind the header's own overflow)
      await more.click();
    }
    await item('A4').click();
    await expect(page.getByText('printA4').filter({ visible: true }).first()).toBeVisible({ timeout: 15000 });
  });

  test('a listing toolbar action waits for a selection and says why', async ({ page }) => {
    await open(page, '/hierarchical-actions-listing');
    const openButton = page.getByRole('button', { name: 'Open', exact: true }).filter({ visible: true }).first();
    await expect(page.getByText('Order one').first()).toBeVisible({ timeout: 15000 });
    await expect(openButton).toBeDisabled();
    // the reason is readable: as the button's description (a tooltip shows it on pointing)
    await expect(openButton).toHaveAccessibleDescription(/select/i);
    // a design system may draw its own box over the native input (SLDS's span takes the pointer):
    // then the input is clicked the way its label would
    const firstRow = page.getByRole('checkbox').nth(1);
    await firstRow.check({ timeout: 3000 }).catch(() => firstRow.dispatchEvent('click'));
    await expect(firstRow).toBeChecked();
    await expect(openButton).toBeEnabled();
    await openButton.click();
    await expect(page.getByText('open O-001').filter({ visible: true }).first()).toBeVisible({ timeout: 15000 });
  });
});
