import { test, expect, Page } from '@playwright/test';

/**
 * A record page's own toolbar button (action-on-view-<method>) runs the same way whether the page
 * was opened from a row of its listing or by its URL — a reload, a shared link. The button bubbles
 * to the listing's crud, which runs the method on the record shown; opened by its URL it was sent
 * to the record class on its own and refused ("no such action").
 *
 * Fixture: DeepLinkShopApp (/deep-shop) — a shell whose menu holds ShopOrders (Listing + Navigable).
 */

const addsTheNote = async (page: Page) => {
    await expect(page.getByText('Acme').first()).toBeVisible();
    await page.locator('vaadin-button').filter({ hasText: 'Add note' }).first().click();
    // a toast is announced twice by design (live region + card): pin to the first
    await expect(page.getByText('Note added to order 1001').first()).toBeVisible();
    // the record stays where it was: no /null route
    await expect(page).toHaveURL(/\/deep-shop\/orders\/1001$/);
};

test('from a row of the listing', async ({ page }) => {
    await page.goto('/deep-shop/orders');
    await page.locator('vaadin-grid-cell-content').filter({ hasText: 'Acme' }).first().click();
    await expect(page).toHaveURL(/\/deep-shop\/orders\/1001$/);
    await addsTheNote(page);
});

test('by its URL', async ({ page }) => {
    await page.goto('/deep-shop/orders/1001');
    await addsTheNote(page);
});

test('after a reload of the record page', async ({ page }) => {
    await page.goto('/deep-shop/orders');
    await page.locator('vaadin-grid-cell-content').filter({ hasText: 'Acme' }).first().click();
    await expect(page).toHaveURL(/\/deep-shop\/orders\/1001$/);
    await page.reload();
    await addsTheNote(page);
});
