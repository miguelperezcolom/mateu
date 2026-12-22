import { test, expect, Page } from '@playwright/test';
import { skipKnownGaps } from '../ux/renderers';

// a renderer's known, NAMED gaps (tests/ux/renderers.ts) are known failures there, never silently skipped
test.beforeEach(({}, testInfo) => skipKnownGaps(testInfo));

/**
 * The app-shell walkthrough (design/walkthrough/app-shell.md), renderer-agnostic half: sample1's
 * ShellApp (@UI("/shell")) walked on whatever renderer serves it — Vaadin (renderer-vaadin) and
 * Redwood/VB (renderer-vb). Only what both draw the same way is asserted: navigation entries by
 * their text, the screens by their content, the toasts by their text.
 */

/** A navigation entry (a menu-bar item on Vaadin, a button of the subheader on Redwood). */
const nav = (page: Page, name: string) =>
  page.getByRole('navigation').getByText(name, { exact: true }).first();

const submit = (page: Page) => expect(page.getByRole('button', { name: 'Submit' })).toBeVisible({ timeout: 20000 });

test.describe('App shell on any renderer (/shell)', () => {

  test('a menu entry navigates, and its deep link survives a reload', async ({ page }) => {
    await page.goto('/shell/probe');
    await expect(page.getByRole('button', { name: 'Where am i' })).toBeVisible({ timeout: 20000 });
    await nav(page, 'Page').click();
    await expect(page).toHaveURL(/\/shell\/page$/);
    await submit(page);
    await page.reload();
    await submit(page);
  });

  test('a group opens and reaches its page', async ({ page }) => {
    await page.goto('/shell/probe');
    await expect(page.getByRole('button', { name: 'Where am i' })).toBeVisible({ timeout: 20000 });
    await nav(page, 'Reports').click();
    // a menu's item, or the entry of the list a tab bar opens for a group's tab (Fiori's icon tab
    // bar: a list in a popover, read by its text — ui5 slots it, so it is no descendant of the
    // item — and clicked on its box, the item's wrapper taking the pointer)
    const menuItem = page.getByRole('menuitem', { name: 'Monthly', exact: true });
    const listed = page.getByText('Monthly', { exact: true }).filter({ visible: true });
    await menuItem.or(listed).first().waitFor();
    await ((await menuItem.count()) ? menuItem : listed.locator('..')).first().click();
    await expect(page).toHaveURL(/\/shell\/reports\/monthly$/);
    await expect(page.getByLabel('Description')).toBeVisible({ timeout: 20000 });
  });

  test('a rule leaf runs the app\'s action', async ({ page }) => {
    await page.goto('/shell/probe');
    await expect(page.getByRole('button', { name: 'Where am i' })).toBeVisible({ timeout: 20000 });
    await nav(page, 'Ping').click();
    await expect(page.getByText('pong').filter({ visible: true }).first()).toBeVisible({ timeout: 20000 });
    await expect(page).toHaveURL(/\/shell\/probe$/);
  });

  test('a header action runs on the app', async ({ page }) => {
    await page.goto('/shell/page');
    await submit(page);
    await page.getByRole('button', { name: 'Sync', exact: true }).click();
    await expect(page.getByText(/synced/).filter({ visible: true }).first()).toBeVisible({ timeout: 20000 });
  });

  test('an @AppContext value picked on the header reaches every screen; the keyboard keeps up', async ({ page }) => {
    await page.goto('/shell/probe');
    await expect(page.getByRole('button', { name: 'Where am i' })).toBeVisible({ timeout: 20000 });
    // the header says the context in use («Region: North · Hotel: …») or, with none, "Context"
    await page.getByRole('button', { name: /^(Region|Context)/ }).filter({ visible: true }).first().click();
    const drawer = page.getByRole('heading', { name: 'Working context' });
    const option = page.getByRole('option', { name: 'South' }).or(page.getByRole('menuitemradio', { name: 'South' })).first();
    await expect(drawer.or(option).first()).toBeVisible();
    if (await drawer.isVisible()) {
      // Redwood: the pickers live in a "Working context" drawer. Picking reloads the screen behind
      // it; the focus used to fall to <body>, so Escape no longer closed the drawer.
      await page.getByRole('combobox', { name: 'Region' }).click();
      await page.getByRole('option', { name: 'South' }).click();
      await expect.poll(() => page.evaluate(() => !!document.activeElement?.closest('oj-select-one'))).toBe(true);
      await page.keyboard.press('Escape');
      await expect(drawer).toBeHidden();
    } else {
      // Vaadin: the pickers sit on the header itself (a choice reloads the page); the choices are a
      // listbox's options, or a menu's single-choice items (Primer's ActionMenu)
      const reloaded = page.waitForEvent('load', { timeout: 10000 }).catch(() => {});
      await option.click();
      // the reload comes a moment after the choice (it is announced first): the screen before it
      // still shows "Where am i", and a click on it then is lost with the page
      await reloaded;
      await expect(page.getByRole('button', { name: 'Where am i' })).toBeVisible({ timeout: 20000 });
    }
    await page.getByRole('button', { name: 'Where am i' }).click();
    await expect(page.getByText(/region=South/).filter({ visible: true }).first()).toBeVisible({ timeout: 20000 });
  });

  test('routes.yaml of the mount: a pinned param and a record master with its default tab', async ({ page }) => {
    await page.goto('/shell/orders/pending');
    await page.getByRole('button', { name: 'Show status' }).click();
    await expect(page.getByText('status=pending').first()).toBeVisible({ timeout: 20000 });

    await page.goto('/shell/customers/7');
    await expect(page.getByText('Customer 7').first()).toBeVisible({ timeout: 20000 });
    await page.getByRole('button', { name: 'Which customer' }).click();
    await expect(page.getByText('orders of 7').first()).toBeVisible({ timeout: 20000 });
  });
});
