import { test, expect } from '@playwright/test';

// An editable @Multiline string is a text area: the line breaks the user types reach the server.
// It used to render as a one-line text field, which turned them into spaces ("a: 1 b: 2").
test.describe('MultilineForm (/multiline)', () => {

  test('a @Multiline field is a text area and its line breaks reach the server', async ({ page }) => {
    await page.goto('/multiline');

    const area = page.locator('vaadin-text-area textarea').first();
    await expect(area).toBeVisible();
    await area.fill('a: 1\nb: 2');
    await area.blur();

    await page.getByRole('button', { name: 'Show' }).click();
    await expect(page.getByText('notes=a: 1\\nb: 2').first()).toBeVisible();
  });

});
