import { test, expect, type Page } from '@playwright/test';

// ---------------------------------------------------------------------------
// The deep-nesting reference screen — /backoffice/hotel/:id (sample1, HotelRecord)
// design/backoffice-components.md A3/A4/A6/A7:
//   record › tabs (General | Conditions | Notes)
//     › sub-tabs (Prices | Allotment | Offers)
//       › a level with its own action bar and a grid (Prices), a calendar + legend (Allotment)
//         › a dialog with tabs of editable tables (Edit rates)
// ---------------------------------------------------------------------------

const tab = (page: Page, name: string) => page.getByRole('tab', { name, exact: true }).first();
const selected = (page: Page, name: string) => expect(tab(page, name)).toHaveAttribute('aria-selected', 'true', { timeout: 15000 });

test.describe('deep nesting reference screen', () => {
  test('a tab path in the URL opens every strip on the way (fresh load)', async ({ page }) => {
    await page.goto('/backoffice/hotel/42/conditions/prices');
    await selected(page, 'Conditions');
    await selected(page, 'Prices');
    await expect(page.getByRole('button', { name: 'Apply rate' }).first()).toBeVisible();
  });

  test('selecting tabs writes the tab path after the record', async ({ page }) => {
    await page.goto('/backoffice/hotel/42');
    await tab(page, 'Conditions').click();
    await expect(page).toHaveURL(/\/backoffice\/hotel\/42\/conditions$/);
    await tab(page, 'Allotment').click();
    await expect(page).toHaveURL(/\/backoffice\/hotel\/42\/conditions\/allotment$/);
    await tab(page, 'Notes').click();
    await expect(page).toHaveURL(/\/backoffice\/hotel\/42\/notes$/);
  });

  test('a level runs its own action with its own state', async ({ page }) => {
    await page.goto('/backoffice/hotel/42/conditions/prices');
    await page.getByRole('button', { name: 'Apply rate' }).first().click();
    await expect(page.getByText(/Applied no rate to 2 rates/).first()).toBeVisible({ timeout: 15000 });
  });

  test('a level opens a dialog whose tabs hold tables', async ({ page }) => {
    await page.goto('/backoffice/hotel/42/conditions/prices');
    await page.getByRole('button', { name: 'Edit rates' }).first().click();
    const dialog = page.getByRole('dialog').first();
    await expect(dialog).toBeVisible({ timeout: 15000 });
    await expect(dialog.getByRole('tab', { name: 'Double room' })).toBeVisible();
    await dialog.getByRole('tab', { name: 'Single room' }).click();
    await expect(dialog.getByRole('spinbutton', { name: 'Price' }).first()).toHaveValue('90');
  });

  test('a rejected save opens the tabs holding the invalid field and focuses it', async ({ page }) => {
    await page.goto('/backoffice/hotel/42/general');
    await selected(page, 'General');
    await page.getByRole('button', { name: 'Save' }).first().click();
    await selected(page, 'Conditions');
    await selected(page, 'Prices');
    await expect(page.getByRole('textbox', { name: /Season/ }).first()).toBeFocused({ timeout: 10000 });
  });

  // ---------------------------------------------------------------- wave 1: one Save (A1/A2/A5)

  test('a bound dialog writes back into the record and the record\'s Save sees it', async ({ page }) => {
    await page.goto('/backoffice/hotel/42/conditions/prices');
    await page.getByRole('textbox', { name: /Season/ }).first().fill('High');
    await page.getByRole('button', { name: 'Edit rates' }).first().click();
    const dialog = page.getByRole('dialog').first();
    await expect(dialog).toBeVisible({ timeout: 15000 });
    await dialog.getByRole('tab', { name: 'Single room' }).click();
    const price = dialog.getByRole('spinbutton', { name: 'Price' }).first();
    await price.fill('95');
    await price.press('Tab');
    await dialog.getByRole('button', { name: 'Apply' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0, { timeout: 15000 });
    await page.getByRole('button', { name: 'Save' }).first().click();
    await expect(page.getByText(/single 95/).first()).toBeVisible({ timeout: 15000 });
  });

  test('cancelling a bound dialog changes nothing', async ({ page }) => {
    await page.goto('/backoffice/hotel/42/conditions/prices');
    await page.getByRole('textbox', { name: /Season/ }).first().fill('High');
    await page.getByRole('button', { name: 'Edit rates' }).first().click();
    const dialog = page.getByRole('dialog').first();
    await dialog.getByRole('tab', { name: 'Single room' }).click();
    const price = dialog.getByRole('spinbutton', { name: 'Price' }).first();
    await price.fill('70');
    await price.press('Tab');
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0, { timeout: 15000 });
    await page.getByRole('button', { name: 'Save' }).first().click();
    await expect(page.getByText(/single 90/).first()).toBeVisible({ timeout: 15000 });
  });

  test('an island that takes part in the record\'s Save is saved by it', async ({ page }) => {
    await page.goto('/backoffice/hotel/42/conditions/offers');
    const headline = page.getByRole('textbox', { name: /Headline/ }).first();
    await expect(headline).toBeVisible({ timeout: 15000 });
    // the island has no Save of its own: the record's is the only one
    await expect(page.getByRole('button', { name: 'Save' })).toHaveCount(1);
    await headline.fill('Summer deal');
    await tab(page, 'Prices').click();
    await page.getByRole('textbox', { name: /Season/ }).first().fill('High');
    await page.getByRole('button', { name: 'Save' }).first().click();
    await expect(page.getByText(/offers: Summer deal/).first()).toBeVisible({ timeout: 15000 });
  });

  test('a tab built when opened loads its level the first time it is shown', async ({ page }) => {
    await page.goto('/backoffice/hotel/42/conditions/prices');
    await expect(page.getByRole('button', { name: 'Apply rate' }).first()).toBeVisible({ timeout: 15000 });
    await expect(page.getByText('Red: closed to sale')).toHaveCount(0);
    await tab(page, 'Allotment').click();
    await expect(page.getByText('Red: closed to sale').first()).toBeVisible({ timeout: 15000 });
    await page.getByRole('button', { name: 'Release rooms' }).first().click();
    await expect(page.getByText(/Rooms released/).first()).toBeVisible({ timeout: 15000 });
  });

  test('an edit-in-place record page is its edit form', async ({ page }) => {
    await page.goto('/backoffice/rooms/R-01');
    const name = page.getByRole('textbox', { name: /Name/ }).first();
    await expect(name).toBeEditable({ timeout: 15000 });
    await expect(page.getByRole('button', { name: 'Reload' }).first()).toBeVisible();
    await expect(page.getByRole('button', { name: 'Edit', exact: true })).toHaveCount(0);
    await name.fill('Double deluxe');
    // the save has to reach the server before the page is left
    await Promise.all([page.waitForResponse(r => r.request().method() === 'POST' && r.url().includes('/sync')), page.getByRole('button', { name: 'Save' }).first().click()]);
    await page.goto('/backoffice/rooms/R-01');
    await expect(page.getByRole('textbox', { name: /Name/ }).first()).toHaveValue('Double deluxe', { timeout: 15000 });
    // put it back for the next run against the same server
    await page.getByRole('textbox', { name: /Name/ }).first().fill('Double');
    await page.getByRole('button', { name: 'Save' }).first().click();
  });
});
