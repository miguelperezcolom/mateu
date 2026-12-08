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
});
