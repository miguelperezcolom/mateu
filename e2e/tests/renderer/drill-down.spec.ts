import { test, expect, type Page } from '@playwright/test';

/**
 * Navigating datasets in depth (design/navigation-in-depth.md, phase 1), renderer-agnostic: five
 * levels authored in mvc-app1's `specs/ui/drill-routes.yaml` — customers → a customer → its orders
 * (`display: page`) → an order → a line — each its own page with its own URL.
 *
 * - a row opens the next level with a RELATIVE row route (`./${row.id}`, or a bare `orders/${row.id}`
 *   the server marks relative because that level is declared below the route on screen);
 * - each level reads its ancestors' path parameters through the `route` scope (titles, sources);
 * - a deep link reloads where it was, and Back walks the levels back.
 *
 * Texts are matched among the VISIBLE ones: a renderer may keep a second, hidden copy (UI5's
 * collapsed-header subtitle).
 */
/** The breadcrumb on screen: the visible navigation landmark each renderer names "Breadcrumb". */
const trail = (page: Page) =>
  page.getByRole('navigation', { name: /breadcrumb/i }).filter({ visible: true }).first();

const openRow = async (page: Page, text: string) => {
  await page.getByText(text, { exact: true }).first().click();
};

test.describe('navigating datasets in depth', () => {
  test('rows drill down level by level, with every ancestor in scope', async ({ page }) => {
    await page.goto('/dd/customers');
    await openRow(page, 'ACME Corp');
    await expect(page).toHaveURL(/\/dd\/customers\/acme$/, { timeout: 15000 });
    await expect(page.getByText('Springfield').filter({ visible: true }).first()).toBeVisible({ timeout: 15000 });

    // the customer's embedded orders: a bare rowRoute, sent relative by the server
    await openRow(page, '1001');
    await expect(page).toHaveURL(/\/dd\/customers\/acme\/orders\/1001$/, { timeout: 15000 });
    await expect(page.getByRole('heading', { name: 'Order 1001' }).first()).toBeVisible({ timeout: 15000 });

    await openRow(page, 'Anvil');
    await expect(page).toHaveURL(/\/dd\/customers\/acme\/orders\/1001\/lines\/7$/, { timeout: 15000 });
    await expect(page.getByText('Line 7 of order 1001 of customer acme').filter({ visible: true }).first()).toBeVisible({ timeout: 15000 });

    // a reload of the deep link lands at the same place
    await page.reload();
    await expect(page.getByText('Line 7 of order 1001 of customer acme').filter({ visible: true }).first()).toBeVisible({ timeout: 15000 });
    await expect(page.getByRole('heading', { name: 'Line 7' }).first()).toBeVisible({ timeout: 15000 });

    // Back walks the levels back
    await page.goBack();
    await expect(page).toHaveURL(/\/dd\/customers\/acme\/orders\/1001$/, { timeout: 15000 });
    await expect(page.getByRole('heading', { name: 'Order 1001' }).first()).toBeVisible({ timeout: 15000 });
    await page.goBack();
    await expect(page).toHaveURL(/\/dd\/customers\/acme$/, { timeout: 15000 });
    await expect(page.getByText('Springfield').filter({ visible: true }).first()).toBeVisible({ timeout: 15000 });
  });

  test('a page child under a record is its own page and keeps the parent in scope', async ({ page }) => {
    await page.goto('/dd/customers/acme/orders');
    await expect(page.getByText('Orders of acme').filter({ visible: true }).first()).toBeVisible({ timeout: 15000 });
    await openRow(page, '1001');
    await expect(page).toHaveURL(/\/dd\/customers\/acme\/orders\/1001$/, { timeout: 15000 });
    await expect(page.getByRole('heading', { name: 'Order 1001' }).first()).toBeVisible({ timeout: 15000 });
  });

  // phase 2: the trail — one crumb per level of the path, each record named as the user saw it
  test('the trail names every level the user went through', async ({ page }) => {
    await page.goto('/dd/customers');
    await openRow(page, 'ACME Corp');
    await expect(page).toHaveURL(/\/dd\/customers\/acme$/, { timeout: 15000 });
    await expect(page.getByText('Springfield').filter({ visible: true }).first()).toBeVisible({ timeout: 15000 });
    await openRow(page, '1001');
    await expect(page.getByRole('heading', { name: 'Order 1001' }).first()).toBeVisible({ timeout: 15000 });
    await openRow(page, 'Anvil');
    await expect(page.getByRole('heading', { name: 'Line 7' }).first()).toBeVisible({ timeout: 15000 });

    // every level, the one skipped on the way down (the customer's orders) included; the customer
    // named by the title the user saw on its page (its route's title reads data, not cheap)
    for (const level of ['Drill customers', 'ACME Corp', 'Orders of acme', 'Order 1001', 'Line 7']) {
      await expect(trail(page)).toContainText(level, { timeout: 15000 });
    }

    // a crumb goes back to its level
    await trail(page).getByText('ACME Corp', { exact: true }).click();
    await expect(page).toHaveURL(/\/dd\/customers\/acme$/, { timeout: 15000 });
    await expect(page.getByText('Springfield').filter({ visible: true }).first()).toBeVisible({ timeout: 15000 });
  });

  test('a cold deep link names the levels it cannot name cheaply by their ids', async ({ page }) => {
    await page.goto('/dd/customers/acme/orders/1001');
    await expect(page.getByRole('heading', { name: 'Order 1001' }).first()).toBeVisible({ timeout: 15000 });
    for (const level of ['Drill customers', 'acme', 'Orders of acme', 'Order 1001']) {
      await expect(trail(page)).toContainText(level, { timeout: 15000 });
    }
  });
});
