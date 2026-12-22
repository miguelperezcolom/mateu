import { test, expect, type Page, type BrowserContext, type Locator } from '@playwright/test';
import { skipKnownGaps } from '../ux/renderers';

// a renderer's known, NAMED gaps (tests/ux/renderers.ts) are known failures there, never silently skipped
test.beforeEach(({}, testInfo) => skipKnownGaps(testInfo));

/**
 * "Open in a new tab / window" (doc ux-patterns/open-in-new-tab.md), renderer-agnostic: every
 * navigation is a real `<a href>` naming the URL its click goes to, so Ctrl/⌘-click (and a middle
 * click) opens it in a new tab, while a plain click stays in the single-page app — no reload. Run by
 * renderer-vaadin, renderer-vaadin-aura and renderer-vb (Redwood) against sample1's `/shell` app
 * (menu entries) and `/capability-books` (a Navigable listing whose rows open the record page).
 */

/** A marker that only survives an in-app navigation: a page load forgets it. */
const markSpa = (page: Page) => page.evaluate(() => { (window as unknown as { __spa: number }).__spa = 1 });
const stillSpa = (page: Page) => page.evaluate(() => (window as unknown as { __spa?: number }).__spa === 1);

/** The visible link whose href ends with `path`. */
const linkTo = (scope: Page | Locator, path: string) =>
  scope.locator(`a[href$="${path}"]`).filter({ visible: true }).first();

/** Runs `gesture` and returns the page it opened. */
const opensNewPage = async (context: BrowserContext, gesture: () => Promise<void>) => {
  const [opened] = await Promise.all([context.waitForEvent('page', { timeout: 15000 }), gesture()]);
  await opened.waitForLoadState('domcontentloaded');
  return opened;
};

const shellReady = async (page: Page) => {
  await page.goto('/shell/probe');
  await expect(page.getByRole('button', { name: 'Where am i' })).toBeVisible({ timeout: 20000 });
};

test.describe('open in a new tab', () => {

  test('a menu entry is a link: its accessible name is its label', async ({ page }) => {
    await shellReady(page);
    const entry = linkTo(page.getByRole('navigation').filter({ visible: true }), '/shell/page');
    await expect(entry).toBeVisible();
    await expect(entry).toHaveText(/Page/);
    // no interactive element inside the link
    expect(await entry.locator('a, button, [role=button]').count()).toBe(0);
  });

  test('Ctrl/⌘-click on a menu entry opens it in a new tab, and this page stays', async ({ page, context }) => {
    await shellReady(page);
    const entry = linkTo(page.getByRole('navigation').filter({ visible: true }), '/shell/page');
    const opened = await opensNewPage(context, () => entry.click({ modifiers: ['ControlOrMeta'] }));
    await expect(opened).toHaveURL(/\/shell\/page$/);
    await expect(opened.getByRole('button', { name: 'Submit' })).toBeVisible({ timeout: 20000 });
    await expect(page).toHaveURL(/\/shell\/probe$/);
    await expect(page.getByRole('button', { name: 'Where am i' })).toBeVisible();
    await opened.close();
  });

  test('a middle click on a menu entry opens it in a new tab', async ({ page, context }) => {
    await shellReady(page);
    const entry = linkTo(page.getByRole('navigation').filter({ visible: true }), '/shell/page');
    const opened = await opensNewPage(context, () => entry.click({ button: 'middle' }));
    await expect(opened).toHaveURL(/\/shell\/page$/);
    await expect(page).toHaveURL(/\/shell\/probe$/);
    await opened.close();
  });

  test('Ctrl/⌘-click on an entry of a group\'s dropdown opens it in a new tab', async ({ page, context }) => {
    await shellReady(page);
    await page.getByRole('navigation').getByText('Reports', { exact: true }).first().click();
    const entry = page.getByRole('menuitem', { name: 'Monthly', exact: true }).first();
    await entry.waitFor();
    const opened = await opensNewPage(context, () => entry.click({ modifiers: ['ControlOrMeta'] }));
    await expect(opened).toHaveURL(/\/shell\/reports\/monthly$/);
    await expect(page).toHaveURL(/\/shell\/probe$/);
    await opened.close();
  });

  test('a plain click on a menu entry stays in the app: no reload, no new tab', async ({ page, context }) => {
    await shellReady(page);
    await markSpa(page);
    const pages = context.pages().length;
    await linkTo(page.getByRole('navigation').filter({ visible: true }), '/shell/page').click();
    await expect(page).toHaveURL(/\/shell\/page$/);
    await expect(page.getByRole('button', { name: 'Submit' })).toBeVisible({ timeout: 20000 });
    expect(await stillSpa(page)).toBe(true);
    expect(context.pages().length).toBe(pages);
  });

  test('Ctrl/⌘-click on a listing row opens its record page in a new tab', async ({ page, context }) => {
    await page.goto('/capability-books');
    await expect(page.getByText('Book 01', { exact: true }).filter({ visible: true }).first()).toBeVisible({ timeout: 20000 });
    // the row's primary cell is a link to the record page
    await expect(linkTo(page, '/capability-books/B-01')).toBeVisible();
    const opened = await opensNewPage(context, () =>
      page.getByText('Book 01', { exact: true }).filter({ visible: true }).first().click({ modifiers: ['ControlOrMeta'] }));
    await expect(opened).toHaveURL(/\/capability-books\/B-01$/);
    await expect(opened.getByText('Book 01').filter({ visible: true }).first()).toBeVisible({ timeout: 20000 });
    await expect(page).toHaveURL(/\/capability-books$/);
    await opened.close();
  });

  test('Ctrl/⌘-click on the row\'s link opens the record page in a new tab', async ({ page, context }) => {
    await page.goto('/capability-books');
    const link = linkTo(page, '/capability-books/B-02');
    await expect(link).toBeVisible({ timeout: 20000 });
    const opened = await opensNewPage(context, () => link.click({ modifiers: ['ControlOrMeta'] }));
    await expect(opened).toHaveURL(/\/capability-books\/B-02$/);
    await expect(page).toHaveURL(/\/capability-books$/);
    await opened.close();
  });

  test('a plain click on a row stays in the app', async ({ page, context }) => {
    await page.goto('/capability-books');
    await expect(page.getByText('Book 03', { exact: true }).filter({ visible: true }).first()).toBeVisible({ timeout: 20000 });
    await markSpa(page);
    const pages = context.pages().length;
    await page.getByText('Book 03', { exact: true }).filter({ visible: true }).first().click();
    await expect(page).toHaveURL(/\/capability-books\/B-03$/, { timeout: 15000 });
    expect(await stillSpa(page)).toBe(true);
    expect(context.pages().length).toBe(pages);
  });
});
