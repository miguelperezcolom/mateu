import { test, expect } from '@playwright/test';

// The step changes under the same URL: the button pressed (Next) became the new step's first one,
// Back, with the focus still on it — a second Enter undid the first.
test('moving to a step takes the focus to its first field, and another Enter does not go back', async ({ page }) => {
  await page.goto('/wizard');
  await page.getByLabel('Name').fill('Ada');
  await page.getByLabel('Email').fill('ada@example.com');
  await page.getByLabel('Email').press('Tab');
  await page.getByRole('button', { name: 'Next' }).press('Enter');
  const street = page.getByLabel('Street');
  await expect(street).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(street).toBeVisible();
  await expect(page.getByRole('button', { name: 'Back' })).toBeVisible();
});
