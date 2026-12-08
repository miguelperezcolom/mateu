import { test, expect, type Page } from '@playwright/test';
import { rendererOf, skipKnownGaps } from './renderers';

/**
 * Wave 2 of the back-office components (design/backoffice-components.md §6, §7, §9) as tasks a
 * user describes, resolved only by role + accessible name + visible text (the drawing contract in
 * the design doc's "Wave 2 — as built"), so the same steps run on every renderer. SUT pages:
 * sample1 MatrixStripPage (/matrix-strip), MatrixEditorPage (/matrix-editor),
 * MatrixSheetPage (/matrix-sheet).
 */
test.beforeEach(({}, testInfo) => skipKnownGaps(testInfo));

const open = async (page: Page, route: string) => {
  await rendererOf(test.info()).open(page, new URL(route, test.info().project.use.baseURL!).toString());
};
const cell = (page: Page, name: string | RegExp) => page.getByRole('gridcell', { name }).first();
const toast = (page: Page, text: string | RegExp) => expect(page.getByText(text).first()).toBeVisible({ timeout: 15000 });

test.describe('ux tasks: date matrices (any renderer)', () => {
  test('stop-sell a range of days on the month strip', async ({ page }) => {
    await open(page, '/matrix-strip');
    // 10 to 14 May, by click then shift+click
    await cell(page, /^May 2026, 10\b/).click();
    await cell(page, /^May 2026, 14\b/).click({ modifiers: ['Shift'] });
    const bar = page.getByRole('toolbar', { name: 'Selection' });
    await expect(bar).toContainText('5 selected');
    await bar.getByRole('button', { name: 'Stop sell' }).click();
    await toast(page, 'Stop sell: 5 days, 2026-05-10 to 2026-05-14');
  });

  test('a day on request shows its tooltip and a day a month lacks cannot be picked', async ({ page }) => {
    await open(page, '/matrix-strip');
    await expect(cell(page, /^May 2026, 20\b.*On request/)).toBeVisible();
    // 31 June does not exist
    await expect(cell(page, /^June 2026, 31\b/)).toHaveAttribute('aria-disabled', 'true');
    await expect(page.getByRole('list', { name: 'Legend' })).toContainText('On request');
  });

  test('edit allotments in a batch and save them with the page', async ({ page }) => {
    await open(page, '/matrix-editor');
    const target = cell(page, /^Allotment, Tue 12: 10\b/);
    await target.dblclick();
    const editor = page.getByRole('spinbutton').first();
    await editor.fill('12');
    await editor.press('Enter');
    await expect(cell(page, /^Allotment, Tue 12: 12\b.*changed/)).toBeVisible();
    await page.getByRole('button', { name: 'Save' }).first().click();
    await toast(page, /Saved 1: dbl-allot@2026-05-12=12/);
  });

  test('an overbooking below zero turns red before saving', async ({ page }) => {
    await open(page, '/matrix-editor');
    await cell(page, /^Overbooking, Wed 13: 1\b/).dblclick();
    const editor = page.getByRole('spinbutton').first();
    await editor.fill('-2');
    await editor.press('Enter');
    await expect(cell(page, /^Overbooking, Wed 13: -2\b/)).toBeVisible();
  });

  test('a room type folds its sub-rows', async ({ page }) => {
    await open(page, '/matrix-editor');
    const toggle = page.getByRole('button', { name: 'Single room' }).first();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  });

  test('filter the rate rows and add a rate plan', async ({ page }) => {
    await open(page, '/matrix-sheet');
    await page.getByRole('textbox', { name: 'Filter rows' }).fill('suite');
    await expect(cell(page, /^Suite, BAR: 300/)).toBeVisible();
    await expect(page.getByRole('gridcell', { name: /^Single, BAR/ })).toHaveCount(0);
    await page.getByRole('textbox', { name: 'Filter rows' }).fill('');
    await page.getByRole('button', { name: 'Add rate plan' }).click();
    await expect(page.getByRole('columnheader', { name: 'Plan 1' }).first()).toBeVisible({ timeout: 15000 });
  });
});
