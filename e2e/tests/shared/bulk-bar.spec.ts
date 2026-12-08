import { test, expect, type Page } from '@playwright/test';

/**
 * Detail page with a dense header and a grid's bulk bar (design/backoffice-components.md §4) —
 * fixture OrderRecord (/backoffice/order/:id) and OrderLines (/backoffice/order-lines) in
 * e2e/sut/modules/sample1. Every action answers a message naming what it did.
 */

const toast = (page: Page, text: string | RegExp) =>
  page.getByText(text).filter({ visible: true }).first();
const button = (page: Page, name: string | RegExp) =>
  page.getByRole('button', { name }).filter({ visible: true }).first();
const rowBox = (page: Page, n: number) => page.getByRole('checkbox').filter({ visible: true }).nth(n);
const pick = async (page: Page, n: number) => {
  const box = rowBox(page, n);
  await box.check({ timeout: 3000 }).catch(() => box.dispatchEvent('click'));
  await expect(box).toBeChecked();
};

test.describe('dense header and bulk bar', () => {
  test('the dense header reads each value under its label, four per row', async ({ page }) => {
    await page.goto('/backoffice/order/A-1001');
    await expect(page.getByText('Northwind Traders').first()).toBeVisible();
    // label above value: the label's box ends before the value's begins, at the same left edge
    const label = page.getByText('Customer', { exact: true }).filter({ visible: true }).first();
    const value = page.getByText('Northwind Traders', { exact: true }).filter({ visible: true }).first();
    const l = (await label.boundingBox())!;
    const v = (await value.boundingBox())!;
    expect(l.y + l.height).toBeLessThanOrEqual(v.y + 1);
    expect(Math.abs(l.x - v.x)).toBeLessThan(4);
    // four cells share the first row: Number, Customer, Status, Currency
    const tops = await Promise.all(
      ['A-1001', 'Northwind Traders', 'Open', 'EUR'].map(async (t) =>
        (await page.getByText(t, { exact: true }).filter({ visible: true }).first().boundingBox())!.y));
    expect(Math.max(...tops) - Math.min(...tops)).toBeLessThan(4);
    // values are not editable
    await expect(page.getByRole('textbox', { name: 'Customer' })).toHaveCount(0);
  });

  test('the bar appears with a selection, counts it, acts on it and clears it', async ({ page }) => {
    await page.goto('/backoffice/order/A-1001');
    await expect(page.getByText('Desk').first()).toBeVisible();
    await expect(page.getByRole('button', { name: 'Confirm lines' }).filter({ visible: true })).toHaveCount(0);
    // the page's own button stays in the page toolbar
    await expect(button(page, 'Print')).toBeVisible();
    await pick(page, 1);
    await pick(page, 3);
    await expect(toast(page, '2 selected')).toBeVisible();
    await button(page, 'Confirm lines').click();
    await expect(toast(page, 'Confirmed L1, L3')).toBeVisible();
  });

  test('a ONE-row action in the overflow waits for one row and says why', async ({ page }) => {
    await page.goto('/backoffice/order/A-1001');
    await pick(page, 1);
    await pick(page, 2);
    // a menu button: a vaadin-menu-bar root reads as a menuitem (as in hierarchical-actions.spec.ts)
    await page.getByRole('menuitem', { name: /^More/ }).or(page.getByRole('button', { name: /^More/ }))
      .filter({ visible: true }).first().click();
    const split = page.getByRole('menuitem', { name: /Split line/ }).filter({ visible: true }).first();
    await expect(split).toBeVisible();
    await expect(split).toBeDisabled();
    await page.keyboard.press('Escape');
    await button(page, 'Clear selection').click();
    await expect(page.getByRole('button', { name: 'Confirm lines' }).filter({ visible: true })).toHaveCount(0);
    await pick(page, 2);
    // a menu button: a vaadin-menu-bar root reads as a menuitem (as in hierarchical-actions.spec.ts)
    await page.getByRole('menuitem', { name: /^More/ }).or(page.getByRole('button', { name: /^More/ }))
      .filter({ visible: true }).first().click();
    await page.getByRole('menuitem', { name: /Split line/ }).filter({ visible: true }).first().click();
    await expect(toast(page, 'Split L2')).toBeVisible();
  });

  test('an action with a confirmation asks before it runs', async ({ page }) => {
    await page.goto('/backoffice/order/A-1001');
    await pick(page, 1);
    await pick(page, 2);
    await button(page, 'Cancel lines').click();
    await expect(toast(page, 'Cancel 2 lines?')).toBeVisible();
    // the confirmation is an alertdialog (as in hierarchical-actions.spec.ts)
    await page.getByRole('alertdialog').or(page.getByRole('dialog')).filter({ visible: true })
      .getByRole('button', { name: /confirm|ok|yes|cancel lines/i }).first().click();
    await expect(toast(page, 'Cancelled 2 lines')).toBeVisible();
  });

  test('a listing asking for a bulk bar draws its selection action there', async ({ page }) => {
    await page.goto('/backoffice/order-lines');
    await expect(page.getByText('Desk').first()).toBeVisible();
    await expect(page.getByRole('button', { name: 'Archive', exact: true }).filter({ visible: true })).toHaveCount(0);
    await pick(page, 1);
    await expect(toast(page, '1 selected')).toBeVisible();
    await button(page, 'Archive').click();
    await expect(toast(page, '1 lines archived')).toBeVisible();
  });
});
