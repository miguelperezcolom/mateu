import { test, expect } from '@playwright/test';

/**
 * MENU_ON_LEFT on a phone (390px): the 16em side menu used to stay open, taking ~40% of the width
 * and squeezing every page to ~150px. Under vaadin-app-layout's overlay breakpoint the menu is now
 * an overlay drawer (its entries are links — Ctrl/⌘-click opens them in a new tab): it starts closed, the ☰ toggle opens it (focus on its first entry), and a
 * navigation or Escape closes it — Escape with the focus back on the toggle.
 */
test.describe('MENU_ON_LEFT at 390px', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/shell-left');
    await expect(page.getByRole('button', { name: 'Submit' })).toBeVisible();
  });

  test('the menu starts closed and the page takes the whole width', async ({ page }) => {
    await expect(page.getByRole('link', { name: 'Yearly' })).toBeHidden();
    const toggle = page.getByRole('button', { name: 'Menu', exact: true });
    await expect(toggle).toBeVisible();
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    const field = await page.getByRole('textbox').first().boundingBox();
    expect(field!.width).toBeGreaterThan(300);
  });

  test('the toggle opens it, a navigation closes it', async ({ page }) => {
    const toggle = page.getByRole('button', { name: 'Menu', exact: true });
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await page.getByRole('link', { name: 'Yearly' }).click();
    await expect(page).toHaveURL(/\/shell-left\/reports\/archive\/yearly$/);
    await expect(page.getByRole('link', { name: 'Yearly' })).toBeHidden();
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  });

  test('Escape closes it and the focus returns to the toggle', async ({ page }) => {
    const toggle = page.getByRole('button', { name: 'Menu', exact: true });
    await toggle.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('link', { name: 'Monthly' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('link', { name: 'Monthly' })).toBeHidden();
    await expect(toggle).toBeFocused();
  });
});

test('MENU_ON_LEFT at 1280px keeps the menu open beside the page, with no toggle', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/shell-left');
  await expect(page.getByRole('link', { name: 'Yearly' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Menu', exact: true })).toBeHidden();
});

/**
 * The other side-menu shells take the same solution. HAMBURGER_MENU is what AUTO picks for a menu of
 * more than 7 entries with groups: it used to load with its drawer open beside a ~100px page and to
 * stay open after a navigation.
 */
test.describe('HAMBURGER_MENU at 390px', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/shell-wide');
  });

  test('the menu starts closed, opens over the page and closes on a navigation', async ({ page }) => {
    const toggle = page.getByRole('button', { name: 'Menu', exact: true });
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    const entry = page.getByRole('navigation').getByRole('link', { name: 'Monthly' });
    await expect(entry).toBeHidden();
    const main = await page.getByRole('main').first().boundingBox();
    expect(main!.width).toBeGreaterThan(350);
    await toggle.click();
    await expect(entry).toBeVisible();
    // over the page, not beside it
    expect((await page.getByRole('main').first().boundingBox())!.width).toBe(main!.width);
    await entry.click();
    await expect(page).toHaveURL(/\/shell-wide\/group\/monthly$/);
    await expect(entry).toBeHidden();
  });

  test('Escape closes it and the focus returns to the toggle', async ({ page }) => {
    const toggle = page.getByRole('button', { name: 'Menu', exact: true });
    await toggle.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('navigation').getByRole('link', { name: 'Monthly' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('navigation').getByRole('link', { name: 'Monthly' })).toBeHidden();
    await expect(toggle).toBeFocused();
  });
});
