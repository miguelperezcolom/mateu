import { test, expect, type Locator, type Page } from '@playwright/test';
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

/** Ticks a checkbox. The fallback clicks the input itself, and only while it is still unticked: check()
 *  also gives up when the box takes the click a moment late, and a second click would undo it. */
const tick = async (box: Locator) => {
  await box.check({ timeout: 3000 }).catch(async () => {
    await box.page().waitForTimeout(300);
    if (!(await box.isChecked())) await box.dispatchEvent('click');
  });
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
    // Redwood hides its "Required" hint once the field says "Enter a value.": the one in sight counts
    await expect(page.getByText(/must not be empty|Cannot be empty|Required|Enter a value|validation errors/i)
      .filter({ visible: true }).first()).toBeVisible();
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

  test('Back and Forward change the content with the URL: list, record, edit', async ({ page }) => {
    // found on Redwood: a record opened by its row changed the URL and, on Back, only the URL came back
    test.setTimeout(90000);
    // its own record: the shared suite runs first on the same app and changes the fixture rows
    const title = `Back and forth ${stamp()}`;
    await open(page, '/full-crud');
    await button(page, /^(New|Create|Add)$/).click();
    await field(page, 'Title').fill(title);
    await field(page, 'Priority').fill('1');
    await button(page, /^(Save|Create)$/).click();
    await expect(page.getByText(title).first()).toBeVisible({ timeout: 15000 });
    await open(page, '/full-crud');
    const listUrl = page.url();
    const row = (title: string) => page.getByText(title, { exact: true }).first();
    const edit = page.getByRole('button', { name: /^Edit$/ }).filter({ visible: true }).first();
    const save = page.getByRole('button', { name: /^Save$/ }).filter({ visible: true }).first();
    await row(title).click();
    await expect.poll(() => page.url(), { timeout: 15000 }).not.toBe(listUrl);
    await expect(edit).toBeVisible({ timeout: 15000 });
    const recordUrl = page.url();
    await edit.click();
    await expect(save).toBeVisible({ timeout: 15000 });
    const editIsAPage = page.url() !== recordUrl;
    if (editIsAPage) {
      await page.goBack();
      await expect(edit).toBeVisible({ timeout: 15000 });
      expect(page.url()).toBe(recordUrl);
    }
    await page.goBack();
    await expect.poll(() => page.url(), { timeout: 15000 }).toBe(listUrl);
    await expect(row(title)).toBeVisible({ timeout: 15000 });
    await expect(edit).toHaveCount(0);
    await page.goForward();
    await expect(edit).toBeVisible({ timeout: 15000 });
    expect(page.url()).toBe(recordUrl);
    await page.goBack();
    await expect(row(title)).toBeVisible({ timeout: 15000 });
  });

  test('Back and Forward walk the pages of a listing that is the whole app', async ({ page }) => {
    test.setTimeout(90000);
    // UI5 lists grow ("Show more"): there is no page to go back to
    test.skip(rendererOf(test.info()).id === 'ui5', 'a growing list has no pages');
    await open(page, '/sideways');
    const item = (n: string) => page.getByText(`Sideways item ${n}`, { exact: true }).first();
    await expect(item('01')).toBeVisible({ timeout: 15000 });
    const listUrl = page.url();
    await page.getByRole('button', { name: /next page|^2$|page 2/i }).filter({ visible: true }).first().click();
    await expect(item('12')).toBeVisible({ timeout: 15000 });
    await expect.poll(() => page.url(), { timeout: 15000 }).toContain('page=1');
    // a record of page 2, and back: page 2, not the first one
    await item('12').click();
    await expect.poll(() => page.url(), { timeout: 15000 }).not.toContain('page=1');
    await page.goBack();
    await expect(item('12')).toBeVisible({ timeout: 15000 });
    await expect(item('01')).toHaveCount(0);
    await page.goBack();
    await expect(item('01')).toBeVisible({ timeout: 15000 });
    expect(page.url()).toBe(listUrl);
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

  test('a multi-line listing row skips empty pairs and keeps long values inside the row', async ({ page }) => {
    // @Line(2) on six columns (MultiLineBookingsListing): the field report on 3.0.19 — "it's not
    // clear what belongs to each booking". The extra line of a row draws only the pairs that have a
    // value (conformance/client/listing-lines.json) and cuts a long one inside the row.
    await open(page, '/multiline-bookings');
    await expect(page.getByText('Mirador Palace Maspalomas').first()).toBeVisible({ timeout: 15000 });
    // two of the five bookings have an IATA code, three a voucher: no "Iata:" / "Voucher:" with
    // nothing after it on the others
    await expect(page.getByText(/Iata/).filter({ visible: true })).toHaveCount(2);
    await expect(page.getByText(/Voucher/).filter({ visible: true })).toHaveCount(3);
    await expect(page.getByText(/Remarks/).filter({ visible: true })).toHaveCount(2);
    // the long remarks are cut inside the row, never pushed past it, and their whole text is the
    // pair's tooltip
    const longPair = page.locator('[title*="written on the booking voucher"]').filter({ visible: true }).first();
    await expect(longPair).toBeVisible();
    const box = await longPair.boundingBox();
    expect(box!.x + box!.width).toBeLessThanOrEqual(page.viewportSize()!.width);
  });

  test('a wide compact grouped listing keeps its heading in view and its pairs apart', async ({ page }) => {
    // The real shape behind the second report (WideMultiLineBookingsListing in WideBookingsApp): a
    // @Compact page — whose spacing tokens shrink to a pixel — wider than the window, grouped by a
    // column that sits LAST. The group heading reads from the first column, the label of a pair is
    // apart from its value, and the page keeps a gutter against the menu.
    await page.setViewportSize({ width: 1440, height: 900 });
    await open(page, '/wide-bookings-app/bookings');
    const heading = page.getByText('Currency: EUR (3)').filter({ visible: true }).first();
    await expect(heading).toBeVisible({ timeout: 15000 });
    const headingBox = await heading.boundingBox();
    expect(headingBox!.x + headingBox!.width).toBeLessThanOrEqual(page.viewportSize()!.width);
    // «Ref. Agency: FBDGXS» — the value starts clearly after the label's colon, not glued to it
    const label = page.getByText('Ref. Agency:', { exact: true }).filter({ visible: true }).first();
    const value = page.getByText('FBDGXS', { exact: true }).filter({ visible: true }).first();
    const [l, v] = [await label.boundingBox(), await value.boundingBox()];
    expect(v!.x - (l!.x + l!.width)).toBeGreaterThanOrEqual(3);
    // the next pair of the line stands apart from this one too
    const next = page.getByText('Booking date:', { exact: true }).filter({ visible: true }).first();
    const n = await next.boundingBox();
    expect(n!.x - (v!.x + v!.width)).toBeGreaterThanOrEqual(8);
  });

  test('a listing with a long value keeps every column inside its card, headers over their values', async ({ page }) => {
    // The third report (WideCustomersListing): one long name used to widen its column until the
    // last column ran off the card with no visible scroll, and the numeric column's header sat left
    // of its right-aligned values. Now the long value is cut (its tooltip has it all), the last
    // column is in view and a header ends where its values end.
    await page.setViewportSize({ width: 1440, height: 900 });
    await open(page, '/wide-bookings-app/customers');
    const value = page.getByText('465', { exact: true }).filter({ visible: true }).first();
    await expect(value).toBeVisible({ timeout: 15000 });
    const last = page.getByText('Market', { exact: true }).filter({ visible: true }).first();
    const lastBox = await last.boundingBox();
    expect(lastBox!.x + lastBox!.width).toBeLessThanOrEqual(page.viewportSize()!.width);
    const header = page.getByText('Agent id', { exact: true }).filter({ visible: true }).first();
    const [h, v] = [await header.boundingBox(), await value.boundingBox()];
    expect(Math.abs((h!.x + h!.width) - (v!.x + v!.width))).toBeLessThanOrEqual(16);
  });

  test('a listing that does not fit scrolls by whole columns, its figures never cut', async ({ page }, info) => {
    test.skip(!info.project.name.includes('redwood'), 'the Redwood renderer fits the columns itself');
    await page.setViewportSize({ width: 1024, height: 900 });
    // beside the docked menu, and alone
    for (const url of ['/wide-bookings-app/customers', '/wide-customers']) {
      await open(page, url);
      await expect(page.getByText('465', { exact: true }).filter({ visible: true }).first()).toBeVisible({ timeout: 15000 });
      const cells = () => page.evaluate(() => {
        const box = document.querySelector('#mateuTable .oj-table-scroller')!;
        const edge = box.getBoundingClientRect();
        const all = [...box.querySelectorAll('tbody td.oj-table-data-cell')].filter((td) => td.textContent!.trim());
        return {
          headers: [...box.querySelectorAll('.oj-table-column-header-text')].filter((h) => h.scrollWidth > h.clientWidth).length,
          cut: all.filter((td) => /^[\d.,/: -]+$/.test(td.textContent!.trim()) && td.scrollWidth > td.clientWidth).length,
          half: all.filter((td) => { const r = td.getBoundingClientRect(); return r.left < edge.right - 1 && r.right > edge.right + 1; }).length,
        };
      });
      await expect.poll(cells).toEqual({ headers: 0, cut: 0, half: 0 });
      await page.evaluate(() => { document.querySelector('#mateuTable .oj-table-scroller')!.scrollLeft = 9999; });
      await expect.poll(cells).toEqual({ headers: 0, cut: 0, half: 0 });
    }
  });

  test('a collection-detail page shows the picked item\'s detail', async ({ page }) => {
    await open(page, '/arch/collection-detail');
    // the items are options (Vaadin), buttons (Redwood), rows… — the user picks one by what it says
    const item = page.getByText('Mirador Plaza España').first();
    await expect(item).toBeVisible({ timeout: 15000 });
    // before a pick the detail side is the archetype's empty state; a pick replaces it
    await expect(page.getByText('Select an item').filter({ visible: true }).first()).toBeVisible();
    await item.click();
    await expect(page.getByText('Select an item').filter({ visible: true })).toHaveCount(0, { timeout: 15000 });
  });
  test('a deep record: the URL opens a sub-tab, its own button acts, a refused save leads to the field', async ({ page }) => {
    // design/backoffice-components.md A3/A4/A6: the reference screen (HotelRecord)
    test.setTimeout(90000);
    const tab = (name: string) => page.getByRole('tab', { name, exact: true })
      .or(page.getByRole('link', { name, exact: true }))
      .or(page.getByRole('button', { name, exact: true }))
      .first();
    await open(page, '/backoffice/hotel/42/conditions/prices');
    // the sub-tab's own action bar is on screen: Conditions › Prices are open
    await expect(button(page, 'Apply rate')).toBeVisible({ timeout: 15000 });
    await button(page, 'Apply rate').click();
    await expect(page.getByText(/Applied no rate to 2 rates/).first()).toBeVisible({ timeout: 15000 });
    // from another tab, a refused save opens Conditions › Prices and focuses Season
    await tab('General').click();
    await expect(button(page, 'Apply rate').filter({ visible: true })).toHaveCount(0, { timeout: 15000 });
    await button(page, 'Save').click();
    await expect(button(page, 'Apply rate')).toBeVisible({ timeout: 15000 });
    await expect(field(page, 'Season')).toBeFocused({ timeout: 10000 });
  });

  test('the tabs of a record are places: Back and Forward open the tab the URL names', async ({ page }) => {
    test.setTimeout(90000);
    const tab = (name: string) => page.getByRole('tab', { name, exact: true })
      .or(page.getByRole('link', { name, exact: true }))
      .or(page.getByRole('button', { name, exact: true }))
      .first();
    const applyRate = button(page, 'Apply rate').filter({ visible: true });
    await open(page, '/backoffice/hotel/42/conditions/prices');
    await expect(applyRate).toHaveCount(1, { timeout: 15000 });
    const prices = page.url();
    await tab('General').click();
    await expect(applyRate).toHaveCount(0, { timeout: 15000 });
    await expect.poll(() => page.url(), { timeout: 15000 }).not.toBe(prices);
    const general = page.url();
    await page.goBack();
    await expect(applyRate).toHaveCount(1, { timeout: 15000 });
    expect(page.url()).toBe(prices);
    await page.goForward();
    await expect(applyRate).toHaveCount(0, { timeout: 15000 });
    expect(page.url()).toBe(general);
  });

  test('a deep record: edit a level, an island and a bound dialog, then one Save keeps them all', async ({ page }) => {
    // design/backoffice-components.md A2/A5: one edit state across levels (HotelRecord)
    test.setTimeout(120000);
    const tab = (name: string) => page.getByRole('tab', { name, exact: true })
      .or(page.getByRole('link', { name, exact: true }))
      .or(page.getByRole('button', { name, exact: true }))
      .first();
    await open(page, '/backoffice/hotel/42/conditions/offers');
    // the Offers island has no Save of its own: the record's Save saves it
    await expect(field(page, 'Headline')).toBeVisible({ timeout: 15000 });
    await field(page, 'Headline').fill('Spring offer');
    await tab('Prices').click();
    await field(page, 'Season').fill('Spring');
    await button(page, 'Save').click();
    await expect(page.getByText(/offers: Spring offer/).first()).toBeVisible({ timeout: 15000 });
    // the Allotment tab is built when opened
    await tab('Allotment').click();
    await expect(button(page, 'Release rooms')).toBeVisible({ timeout: 15000 });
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

  test('a clickable timeline event says its title once, and no line crosses it', async ({ page }) => {
    await open(page, '/arch/interactive');
    const title = page.getByText('Created', { exact: false }).filter({ visible: true });
    await expect(title.first()).toBeVisible({ timeout: 15000 });
    await expect(title.first()).toHaveText(/^\s*Created\s*$/);
    await expect(title).toHaveCount(1);
    // SLDS draws the line as the item's ::before
    const crossing = await title.first().evaluate((el) => {
      const item = el.closest('.slds-timeline__item_expandable');
      if (!item) return false;
      const line = getComputedStyle(item, '::before');
      const x = item.getBoundingClientRect().left + parseFloat(line.left) + parseFloat(line.marginLeft);
      const range = document.createRange();
      range.selectNodeContents(el);
      return x + parseFloat(line.width) > range.getBoundingClientRect().left;
    });
    expect(crossing).toBe(false);
  });

  test('a list in a tab opens a record and comes back inside the tab', async ({ page }) => {
    await open(page, '/polish/trips/T-1');
    await expect(page.getByText('Oslo').first()).toBeVisible({ timeout: 20000 });
    const where = new URL(page.url()).pathname;
    await page.getByText('5/3/2027', { exact: true }).first().click();
    const back = button(page, /^Back to list$/);
    await expect(back).toBeVisible({ timeout: 15000 });
    await expect(page.getByText('Ada Moreno').first()).toBeVisible();
    await back.click();
    await expect(page.getByText('Oslo').first()).toBeVisible({ timeout: 15000 });
    await button(page, /^New$/).click();
    await button(page, /^Cancel$/).click();
    await expect(page.getByText('Oslo').first()).toBeVisible({ timeout: 15000 });
    expect(new URL(page.url()).pathname).toBe(where);
  });

  test("the browser's Back from a record opened in a tab returns to the tab's list", async ({ page }) => {
    await open(page, '/sideways');
    await open(page, '/polish/trips/T-1');
    await expect(page.getByText('Oslo').first()).toBeVisible({ timeout: 20000 });
    const where = new URL(page.url()).pathname;
    await page.getByText('5/3/2027', { exact: true }).first().click();
    await expect(button(page, /^Back to list$/)).toBeVisible({ timeout: 15000 });
    await page.goBack();
    await expect(page.getByText('Oslo').filter({ visible: true }).first()).toBeVisible({ timeout: 15000 });
    await expect(button(page, /^Back to list$/)).toHaveCount(0);
    expect(new URL(page.url()).pathname).toBe(where);
    // back on the list with the page's own button: the next Back leaves the page
    await page.getByText('5/3/2027', { exact: true }).first().click();
    await button(page, /^Back to list$/).click();
    await expect(page.getByText('Oslo').filter({ visible: true }).first()).toBeVisible({ timeout: 15000 });
    await page.goBack();
    await expect.poll(() => new URL(page.url()).pathname, { timeout: 15000 }).toBe('/sideways');
  });

  test('a click on any cell of a row of a list in a tab opens it', async ({ page }) => {
    await open(page, '/polish/trips/T-1');
    const cell = page.getByText('Oslo', { exact: true }).filter({ visible: true }).first();
    await expect(cell).toBeVisible({ timeout: 20000 });
    await cell.click();
    await expect(button(page, /^Back to list$/)).toBeVisible({ timeout: 15000 });
    await expect(page.getByText('Ada Moreno').first()).toBeVisible();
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
    await tick(firstRow);
    await expect(firstRow).toBeChecked();
    await expect(openButton).toBeEnabled();
    await openButton.click();
    await expect(page.getByText('open O-001').filter({ visible: true }).first()).toBeVisible({ timeout: 15000 });
  });

  test('confirm two lines of an order from the bulk bar', async ({ page }) => {
    // design/backoffice-components.md §4: a dense header over the lines; the grid's bulk bar shows
    // only while lines are selected and acts on them
    test.setTimeout(90000);
    await open(page, '/backoffice/order/A-1001');
    // the dense header: each value is read with its label
    await expect(page.getByText('Northwind Traders').first()).toBeVisible({ timeout: 15000 });
    await expect(page.getByText('Sales rep', { exact: true }).first()).toBeVisible();
    const confirm = page.getByRole('button', { name: 'Confirm lines', exact: true }).filter({ visible: true });
    await expect(page.getByText('Desk').first()).toBeVisible();
    // no selection, no bar
    await expect(confirm).toHaveCount(0);
    const rows = page.getByRole('checkbox').filter({ visible: true });
    const pick = async (n: number) => {
      const box = rows.nth(n);
      await tick(box);
      await expect(box).toBeChecked();
    };
    // the first checkbox selects them all: lines L1 and L3
    await pick(1);
    await pick(3);
    await expect(page.getByText(/2 selected/).filter({ visible: true }).first()).toBeVisible({ timeout: 10000 });
    await confirm.first().click();
    await expect(page.getByText('Confirmed L1, L3').filter({ visible: true }).first()).toBeVisible({ timeout: 15000 });
  });

  test('a listing that asks for a bulk bar shows its action once rows are selected', async ({ page }) => {
    await open(page, '/backoffice/order-lines');
    await expect(page.getByText('Desk').first()).toBeVisible({ timeout: 15000 });
    const archive = page.getByRole('button', { name: 'Archive', exact: true }).filter({ visible: true });
    await expect(archive).toHaveCount(0);
    const box = page.getByRole('checkbox').filter({ visible: true }).nth(1);
    await tick(box);
    await expect(page.getByText(/1 selected/).filter({ visible: true }).first()).toBeVisible({ timeout: 10000 });
    await archive.first().click();
    await expect(page.getByText('1 lines archived').filter({ visible: true }).first()).toBeVisible({ timeout: 15000 });
    // Clear selection empties it and the bar goes
    const box2 = page.getByRole('checkbox').filter({ visible: true }).nth(2);
    await tick(box2);
    await page.getByRole('button', { name: 'Clear selection' }).filter({ visible: true }).first().click();
    await expect(archive).toHaveCount(0, { timeout: 10000 });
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


  test('an order book shows each order once, its line types and a summary per currency that follows the search', async ({ page }) => {
    // OrderLinesListing (wave 1 §2–§3): one row per order line, the order columns drawn only on
    // its first line (@GroupBy(display = SPAN)), the line type as an icon named by its label, and a
    // band with one line per currency above the grid, recomputed by every search
    await open(page, '/order-lines');
    await expect(page.getByText('MAD → LPA').first()).toBeVisible({ timeout: 15000 });
    // ORD-1 and ORD-3 have two lines each: their ref is on screen once
    await expect(page.getByText('ORD-1', { exact: true }).filter({ visible: true })).toHaveCount(1);
    await expect(page.getByText('ORD-3', { exact: true }).filter({ visible: true })).toHaveCount(1);
    // the line type is an icon whose accessible name is its label
    await expect(page.locator('[aria-label="Flight"], [title="Flight"]').filter({ visible: true }).first()).toBeVisible();
    // the summary band: one line per currency, before any search
    const summary = page.getByRole('group', { name: 'Summary' }).or(page.getByRole('region', { name: 'Summary' })).first();
    await expect(summary).toBeVisible();
    await expect(summary).toContainText('EUR');
    await expect(summary).toContainText('USD');
    // a search for one customer: the band follows it (Northwind only bought in EUR)
    const search = page.getByRole('searchbox').or(page.getByRole('textbox', { name: /search/i })).or(page.getByRole('combobox', { name: /search/i })).first();
    await search.fill('Northwind');
    await search.press('Enter');
    await expect(summary).not.toContainText('USD', { timeout: 15000 });
    await expect(summary).toContainText('EUR');
  });

  test('what was typed in a tab is still there after visiting another tab', async ({ page }) => {
    // TabShortcutForm: three tabs, one field each
    await open(page, '/tab-shortcuts');
    const tab = (name: string) => page.getByRole('tab', { name }).or(page.locator('oj-tab-bar').getByText(name, { exact: true })).filter({ visible: true }).first();
    const field = (name: RegExp) => page.getByRole('textbox', { name }).filter({ visible: true }).first();
    await field(/first name/i).fill('Ada');
    await field(/first name/i).press('Tab');
    await tab('Contact').click();
    await expect(field(/email/i)).toBeVisible();
    await tab('General').click();
    await expect(field(/first name/i)).toHaveValue('Ada');
  });

  test('the parts of a record are tabs under its title: one is chosen, and choosing another keeps the focus', async ({ page }) => {
    await open(page, '/master-detail');
    // tabs of the design system, or its navigation links drawn as tabs
    const part = (name: string) => page.getByRole('tab', { name, exact: true }).or(page.getByRole('link', { name, exact: true })).first();
    const chosen = (name: string) => expect.poll(() => part(name).evaluate(e => e.getAttribute('aria-selected') === 'true' || e.getAttribute('aria-current') === 'page')).toBe(true);
    await expect(page.getByRole('button', { name: 'Items', exact: true })).toHaveCount(0);
    await chosen('Customer');
    await expect(page.getByText('Acme Corp')).toBeVisible();
    await part('Items').click();
    await expect(page.getByText('3 items')).toBeVisible();
    await expect(page.getByText('Acme Corp')).toHaveCount(0);
    await chosen('Items');
    await expect.poll(() => focusedText(page)).toContain('Items');
  });

  test('a compact app is compact everywhere, and the user can switch back to the ordinary density', async ({ page }) => {
    // CompactBackOfficeApp: @App(density = COMPACT, densityToggle = true)
    await page.addInitScript(() => { try { localStorage.removeItem('mateu-density'); } catch { /* */ } });
    await open(page, '/compact-app/orders');
    const density = () => page.evaluate(() => document.documentElement.getAttribute('data-mateu-density'));
    await expect.poll(density, { timeout: 15000 }).toBe('compact');
    const toggle = page.getByRole('switch', { name: 'Compact view' })
      .or(page.getByRole('checkbox', { name: 'Compact view' }))
      .or(page.getByRole('button', { name: 'Compact view' })).first();
    await toggle.click();
    await expect.poll(density).not.toBe('compact');
    // the choice is the user's: it is kept for the next visit
    const stored = await page.evaluate(() => localStorage.getItem('mateu-density'));
    expect(stored).toBe('default');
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

