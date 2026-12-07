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
/** The text of the focused element (through shadow roots), the row it is in and the hosts it sits
 *  in — a grid cell's text is slotted, so what is around it is read too. */
const focusedText = (page: Page) => page.evaluate(() => {
  let el: Element | null = document.activeElement;
  while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
  if (!el) return '';
  const textOf = (e: Element): string => {
    const slots = e.querySelectorAll('slot');
    const slotted = Array.from(slots).flatMap(s => (s as HTMLSlotElement).assignedNodes({ flatten: true }))
      .map(n => n.textContent ?? '').join(' ');
    // textContent, not innerText: a design-system row's cells can be laid out where innerText reads nothing
    return `${e.textContent ?? ''} ${slotted}`;
  };
  const row = el.closest('tr, [role="row"], li') ?? el;
  // a design-system row (ui5-table-row…) keeps its cells in light DOM slotted into its shadow root:
  // the hosts the focused element sits in carry the text
  const hosts: string[] = [];
  let root = el.getRootNode() as ShadowRoot | Document;
  for (let i = 0; i < 3 && root instanceof ShadowRoot; i++) {
    const host = root.host;
    // only a row's own host: a page-level host would hold every row's text
    if (/row|item/.test(host.localName) || /^(row|listitem|option)$/.test(host.getAttribute('role') ?? '')) hosts.push(textOf(host));
    root = root.host.getRootNode() as ShadowRoot | Document;
  }
  return `${textOf(el)} ${textOf(row)} ${hosts.join(' ')}`;
});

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

  test('open a row, go to the next and previous record, and Back finds the list as it was', async ({ page }) => {
    // navigation in depth §5–§6 (design/navigation-in-depth.md): the record page declares no peer
    // navigation; its previous / next come from the listing the user opened it from — across the
    // listing's pages — and Back finds the listing with the opened row focused
    test.setTimeout(90000);
    await open(page, '/sideways');
    const listUrl = page.url();
    await page.getByText('Sideways item 03', { exact: true }).first().click();
    await expect.poll(() => page.url(), { timeout: 15000 }).not.toBe(listUrl);
    const next = page.getByRole('button', { name: /^Next(:|$)/ }).first();
    const previous = page.getByRole('button', { name: /^Previous(:|$)/ }).first();
    await expect(next).toBeEnabled({ timeout: 15000 });
    await next.click();
    await expect(page.getByText('Sideways item 04').first()).toBeVisible({ timeout: 15000 });
    await previous.click();
    await expect(page.getByText('Sideways item 03').first()).toBeVisible({ timeout: 15000 });
    // the last row of the first page (10 a page): next asks the listing's search for page 2
    await open(page, '/sideways');
    await page.getByText('Sideways item 10', { exact: true }).first().click();
    await expect(next).toBeEnabled({ timeout: 15000 });
    await next.click();
    await expect(page.getByText('Sideways item 11').first()).toBeVisible({ timeout: 15000 });
    // Back through the records to the listing: the row opened from it has the focus
    for (let i = 0; i < 6 && page.url() !== listUrl; i++) await page.goBack();
    await expect.poll(() => page.url(), { timeout: 15000 }).toBe(listUrl);
    await expect.poll(() => focusedText(page), { timeout: 15000 }).toContain('Sideways item 10');
  });

  test('a record reached by a link, not from its listing, has no automatic previous / next', async ({ page }) => {
    await open(page, '/sideways');
    const listUrl = page.url();
    await page.getByText('Sideways item 05', { exact: true }).first().click();
    await expect.poll(() => page.url(), { timeout: 15000 }).not.toBe(listUrl);
    await expect(page.getByRole('button', { name: /^Next(:|$)/ }).first()).toBeEnabled({ timeout: 15000 });
    const record = page.url();
    // a cold deep link in a fresh tab: no collection was opened in it
    const fresh = await page.context().newPage();
    const renderer = rendererOf(test.info());
    await renderer.open(fresh, record);
    await expect(fresh.getByText('Sideways item 05').first()).toBeVisible({ timeout: 15000 });
    await expect(fresh.getByRole('button', { name: /^(Next|Previous)(:|$)/ })).toHaveCount(0);
    await fresh.close();
  });

  test('drill down three levels, step sideways, switch the customer in the trail and keep the level', async ({ page }) => {
    // navigation in depth §5–§7 (design/navigation-in-depth.md): customers → a customer → its order →
    // Back; previous / next among the customers the listing showed; the ▾ on the customer's crumb
    // swaps ACME for Globex and keeps the level below it (ACME's orders → Globex's orders)
    test.setTimeout(120000);
    await open(page, '/dd/customers');
    await page.getByText('ACME Corp', { exact: true }).first().click();
    await expect.poll(() => page.url(), { timeout: 15000 }).toMatch(/\/dd\/customers\/acme$/);
    await expect(page.getByText('Springfield').filter({ visible: true }).first()).toBeVisible({ timeout: 15000 });
    await page.getByText('1001', { exact: true }).first().click();
    await expect(page.getByRole('heading', { name: 'Order 1001' }).first()).toBeVisible({ timeout: 15000 });
    // Back finds the customer as it was
    await page.goBack();
    await expect.poll(() => page.url(), { timeout: 15000 }).toMatch(/\/dd\/customers\/acme$/);
    await expect(page.getByText('Springfield').filter({ visible: true }).first()).toBeVisible({ timeout: 15000 });
    // sideways: the next customer of the listing, and back
    const next = page.getByRole('button', { name: /^Next(:|$)/ }).first();
    await expect(next).toBeEnabled({ timeout: 15000 });
    await next.click();
    await expect(page.getByText('Cypress Creek').filter({ visible: true }).first()).toBeVisible({ timeout: 15000 });
    await page.getByRole('button', { name: /^Previous(:|$)/ }).first().click();
    await expect(page.getByText('Springfield').filter({ visible: true }).first()).toBeVisible({ timeout: 15000 });
    // down to the order, then up to the customer's orders through the trail
    await page.getByText('1001', { exact: true }).first().click();
    await expect(page.getByRole('heading', { name: 'Order 1001' }).first()).toBeVisible({ timeout: 15000 });
    const crumbs = page.getByRole('navigation', { name: /breadcrumb/i }).filter({ visible: true }).first();
    await crumbs.getByText('Orders of acme', { exact: true }).click();
    await expect.poll(() => page.url(), { timeout: 15000 }).toMatch(/\/dd\/customers\/acme\/orders$/);
    // the switcher on the customer's crumb
    await button(page, /^Switch ACME Corp$/).click();
    // a combobox (Vaadin, Primer…), a textbox or a search box (a ui5-input of type Search) — named "Find…"
    await page.getByRole('combobox', { name: /^Find/ }).or(page.getByRole('textbox', { name: /^Find/ }))
      .or(page.getByRole('searchbox', { name: /^Find/ })).first().fill('glo');
    await page.getByRole('option', { name: /Globex/ }).first().click();
    await expect.poll(() => page.url(), { timeout: 15000 }).toMatch(/\/dd\/customers\/globex\/orders$/);
    await expect(page.getByText('Orders of globex').filter({ visible: true }).first()).toBeVisible({ timeout: 15000 });
    await expect(page.getByText('2001', { exact: true }).filter({ visible: true }).first()).toBeVisible({ timeout: 15000 });
  });

});
