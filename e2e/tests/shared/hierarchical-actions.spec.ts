import { test, expect, type Page } from '@playwright/test';

/**
 * Hierarchical actions (design/backoffice-components.md §B) on the Vaadin renderer — fixtures
 * HierarchicalActionsPage (/hierarchical-actions) and HierarchicalActionsListing
 * (/hierarchical-actions-listing) in e2e/sut/modules/sample1. Every action answers a message
 * naming itself, so a test knows which one ran.
 */

/** A menu trigger or item, by name: vaadin-menu-bar draws both as `menuitem`, the neutral menu as button/menuitem. */
const menuItem = (page: Page, name: string | RegExp) => {
  const pattern = typeof name === 'string' ? exactLabel(name) : name;
  return page.getByRole('menuitem', { name: pattern })
    .or(page.getByRole('button', { name: pattern }))
    .filter({ visible: true })
    .first();
};

/** The whole name, give or take the submenu arrow vaadin-menu-bar draws as an icon-font glyph (it joins the name). */
const exactLabel = (label: string) =>
  new RegExp(`^${label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[\\s\\uE000-\\uF8FF]*$`);

/** Every menu has finished closing (a closing overlay still holds its items for a moment). */
const menusClosed = (page: Page) => expect(page.getByRole('menu').filter({ visible: true })).toHaveCount(0);

const toast = (page: Page, text: string) => page.getByText(text, { exact: true }).filter({ visible: true }).first();

test.describe('hierarchical actions', () => {
  test('a three-level toolbar menu walked with the keyboard only', async ({ page }) => {
    await page.goto('/hierarchical-actions');
    const documents = menuItem(page, 'Documents');
    await expect(documents).toBeVisible();
    await documents.focus();
    await page.keyboard.press('ArrowDown');
    // level 1: Invoice, Print ›, Export section (CSV, PDF); Archive is for admins only
    await expect(menuItem(page, 'Invoice')).toBeVisible();
    await expect(page.getByRole('menuitem', { name: 'Archive' })).toHaveCount(0);
    await expect(page.getByText('Export', { exact: true }).filter({ visible: true }).first()).toBeVisible();
    // down to Print and into its submenu, then into Formats (level 3) and run A4
    await walkTo(page, 'Print');
    await page.keyboard.press('ArrowRight');
    await expect(menuItem(page, 'Delivery note')).toBeVisible();
    await walkTo(page, 'Formats');
    await page.keyboard.press('ArrowRight');
    await expect(menuItem(page, 'Letter')).toBeVisible();
    await walkTo(page, 'A4');
    await page.keyboard.press('Enter');
    await expect(toast(page, 'printA4')).toBeVisible();
  });

  test('a disabled item stays in the menu, focusable, and tells why', async ({ page }) => {
    await page.goto('/hierarchical-actions');
    await setStatus(page, 'CLOSED');
    await menuItem(page, 'Documents').click();
    const invoice = menuItem(page, 'Invoice');
    await expect(invoice).toBeVisible();
    await expect(invoice).toHaveAttribute('aria-disabled', 'true');
    await expect(invoice).toHaveAttribute('aria-description', 'Only open orders can be invoiced');
    // pointing at it shows the reason
    await invoice.hover();
    await expect(page.getByText('Only open orders can be invoiced').filter({ visible: true }).first()).toBeVisible();
    // pressing it runs nothing
    await invoice.click({ force: true });
    await expect(toast(page, 'invoice')).toHaveCount(0);
    // reopened, it runs
    await page.keyboard.press('Escape');
    await setStatus(page, 'OPEN');
    await menuItem(page, 'Documents').click();
    await expect(menuItem(page, 'Invoice')).not.toHaveAttribute('aria-disabled', 'true');
    await menuItem(page, 'Invoice').click();
    await expect(toast(page, 'invoice')).toBeVisible();
  });

  test('an item that asks first: Cancel sends nothing, Confirm runs it', async ({ page }) => {
    await page.goto('/hierarchical-actions');
    const sent: string[] = [];
    page.on('request', (r) => {
      if (r.method() === 'POST' && r.url().includes('/mateu/v3/')) sent.push(JSON.parse(r.postData() ?? '{}').actionId);
    });
    await menuItem(page, 'Documents').click();
    await menuItem(page, 'PDF').click();
    const dialog = page.getByRole('alertdialog');
    await expect(dialog).toContainText('Export ORD-001 as PDF?');
    await dialog.getByRole('button', { name: /cancel|no/i }).click();
    await expect(dialog).toHaveCount(0);
    expect(sent).not.toContain('exportPdf');
    await menuItem(page, 'Documents').click();
    await menuItem(page, 'PDF').click();
    // the confirm button carries the action's own name
    await page.getByRole('alertdialog').getByRole('button', { name: 'PDF' }).click();
    await expect(toast(page, 'exportPdf')).toBeVisible();
  });

  test('a footer with more buttons than fit overflows into More', async ({ page }) => {
    await page.setViewportSize({ width: 700, height: 800 });
    await page.goto('/hierarchical-actions');
    // at this width the page toolbar itself overflows: Open dialog is in its More menu
    await menuItem(page, 'More').click();
    await menuItem(page, 'Open dialog').click();
    const dialog = page.getByRole('dialog', { name: 'Many actions' });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Approve', exact: true })).toBeVisible();
    const more = dialog.getByRole('menuitem', { name: 'More' }).or(dialog.getByRole('button', { name: 'More' })).first();
    await expect(more).toBeVisible();
    await more.click();
    await menuItem(page, 'Export history').click();
    await expect(toast(page, 'exportHistory')).toBeVisible();
  });

  test('listing toolbar items follow the selection, with their reasons', async ({ page }) => {
    await page.goto('/hierarchical-actions-listing');
    await expect(page.getByText('Order three').first()).toBeVisible();
    const open = page.getByRole('button', { name: 'Open', exact: true });
    const archive = page.getByRole('button', { name: 'Archive', exact: true });
    const importButton = page.getByRole('button', { name: 'Import', exact: true });
    await expect(importButton).toBeEnabled();
    await expect(open).toBeDisabled();
    await expect(archive).toBeDisabled();
    await expect(open).toHaveAttribute('aria-description', /select/i);
    const checkboxes = page.locator('vaadin-grid vaadin-checkbox');
    await checkboxes.nth(1).click();
    await expect(open).toBeEnabled();
    await expect(archive).toBeEnabled();
    await checkboxes.nth(2).click();
    await expect(open).toBeDisabled();
    await archive.click();
    const dialog = page.getByRole('alertdialog');
    await expect(dialog).toContainText('Archive 2 orders?');
    await dialog.getByRole('button', { name: /^Archive/ }).click();
    await expect(toast(page, '2 archived')).toBeVisible();
  });

  test('a row menu: submenu, section, a disabled row item with its reason, a confirmed delete', async ({ page }) => {
    await page.goto('/hierarchical-actions-listing');
    await expect(page.getByText('Order three').first()).toBeVisible();
    const rowMenu = (n: number) => page.getByRole('menuitem', { name: 'Row actions' }).nth(n);
    await rowMenu(2).click();
    const approve = menuItem(page, 'Approve');
    await expect(approve).toHaveAttribute('aria-disabled', 'true');
    await expect(approve).toHaveAttribute('aria-description', 'A closed order cannot be approved');
    await page.keyboard.press('Escape');
    await menusClosed(page);
    await rowMenu(0).click();
    await menuItem(page, 'Print').hover();
    await menuItem(page, 'Delivery note').click();
    await expect(toast(page, 'printRowNote O-001')).toBeVisible();
    await menusClosed(page);
    await rowMenu(1).click();
    await menuItem(page, 'Delete').click();
    await expect(page.getByRole('alertdialog')).toContainText('Delete order O-002?');
    await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click();
    await expect(page.getByText(/deleteRow O-002/).filter({ visible: true }).first()).toBeVisible();
  });
});

/** Moves the keyboard focus down the open menu until the focused item is `name`. */
async function walkTo(page: Page, name: string) {
  for (let i = 0; i < 12; i++) {
    const focused = await page.evaluate(() => {
      let el: Element | null = document.activeElement;
      while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
      return (el?.textContent ?? '').trim();
    });
    if (focused.startsWith(name)) return;
    await page.keyboard.press('ArrowDown');
  }
  throw new Error(`the keyboard never reached "${name}"`);
}

/** Sets the order's status field (the fixture's Close/Reopen change it without re-rendering). */
async function setStatus(page: Page, status: string) {
  const field = page.getByRole('textbox', { name: /status/i }).first();
  await field.fill(status);
  await field.press('Tab');
}
