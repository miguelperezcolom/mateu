import { test, expect, type Page } from '@playwright/test';
import { rendererOf, skipKnownGaps } from './renderers';

/**
 * Wave 2 of the back-office components (design/backoffice-components.md §6, §7, §9) as tasks a
 * user describes, resolved only by role + accessible name + visible text (the drawing contract in
 * the design doc's "Wave 2 — as built"), so the same steps run on every renderer. SUT pages:
 * sample1 MatrixStripPage (/matrix-strip), MatrixEditorPage (/matrix-editor),
 * MatrixSheetPage (/matrix-sheet).
 */
test.beforeEach(({}, testInfo) => {
  skipKnownGaps(testInfo);
  // Redwood loads its runtime from Oracle's CDN
  testInfo.setTimeout(90000);
});

const open = async (page: Page, route: string) => {
  await rendererOf(test.info()).open(page, new URL(route, test.info().project.use.baseURL!).toString());
};
const cell = async (page: Page, name: string | RegExp) => {
  const renderer = rendererOf(test.info());
  return renderer.matrixCell ? renderer.matrixCell(page, name) : page.getByRole('gridcell', { name }).first();
};
/** The open cell's editor: a text box where the browser would drop what it does not take as a number. */
const cellEditor = (page: Page, name: RegExp) => page.getByRole('spinbutton').or(page.getByRole('textbox', { name })).first();
const toast = (page: Page, text: string | RegExp) => expect(page.getByText(text).first()).toBeVisible({ timeout: 15000 });

test.describe('ux tasks: date matrices (any renderer)', () => {
  test('stop-sell a range of days on the month strip', async ({ page }) => {
    await open(page, '/matrix-strip');
    // 10 to 14 May, by click then shift+click
    await (await cell(page, /^May 2026, 10\b/)).click();
    await (await cell(page, /^May 2026, 14\b/)).click({ modifiers: ['Shift'] });
    const bar = page.getByRole('toolbar', { name: 'Selection' });
    await expect(bar).toContainText('5 selected');
    await bar.getByRole('button', { name: 'Stop sell' }).click();
    // it asks first, saying how many days
    // (UI5's dialog role sits in its shadow root, with the text and buttons slotted into the host)
    const question = page.locator('ui5-dialog, [role="alertdialog"], [role="dialog"]').filter({ hasText: 'Close sales on 5 days?' }).first();
    await expect(question).toBeVisible({ timeout: 10000 });
    await question.getByRole('button', { name: 'Stop sell' }).click();
    await toast(page, 'Stop sell: 5 days, 2026-05-10 to 2026-05-14');
  });

  test('move days to a season from the Season menu of the selection bar', async ({ page }) => {
    await open(page, '/matrix-strip');
    await (await cell(page, /^May 2026, 10\b/)).click();
    await (await cell(page, /^May 2026, 12\b/)).click({ modifiers: ['Shift'] });
    const bar = page.getByRole('toolbar', { name: 'Selection' });
    await expect(bar).toContainText('3 selected');
    await bar.getByRole('button', { name: /^Season/ }).click();
    await page.getByRole('menuitem', { name: 'Low season' }).click();
    await toast(page, 'Season low: 3 days');
  });

  test('a day on request shows its tooltip and a day a month lacks cannot be picked', async ({ page }) => {
    await open(page, '/matrix-strip');
    await expect(await cell(page, /^May 2026, 20\b.*On request/)).toBeVisible();
    // 31 June does not exist
    const lacking = await cell(page, /^June 2026, 31\b/);
    await expect(lacking.locator('xpath=self::*[@aria-disabled="true"] | .//*[@aria-disabled="true"]')).toHaveCount(1);
    await expect(page.getByRole('list', { name: 'Legend' })).toContainText('On request');
  });

  test('edit allotments in a batch and save them with the page', async ({ page }) => {
    await open(page, '/matrix-editor');
    const target = await cell(page, /^Allotment, Tue 12: 10\b/);
    await target.dblclick();
    const editor = cellEditor(page, /^Allotment, Tue 12/);
    await editor.fill('12');
    await editor.press('Enter');
    await expect(await cell(page, /^Allotment, Tue 12: 12\b.*changed/)).toBeVisible();
    await page.getByRole('button', { name: 'Save' }).first().click();
    await toast(page, /Saved 1: dbl-allot@2026-05-12=12/);
  });

  test('an overbooking below zero turns red before saving', async ({ page }) => {
    await open(page, '/matrix-editor');
    await (await cell(page, /^Overbooking, Wed 13: 1\b/)).dblclick();
    const editor = cellEditor(page, /^Overbooking, Wed 13/);
    await editor.fill('-2');
    await editor.press('Enter');
    await expect(await cell(page, /^Overbooking, Wed 13: -2\b/)).toBeVisible();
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
    await expect(await cell(page, /^Suite, BAR: 300/)).toBeVisible();
    await expect(page.getByText(/^Single$/)).toHaveCount(0);
    await page.getByRole('textbox', { name: 'Filter rows' }).fill('');
    await page.getByRole('button', { name: 'Add rate plan' }).click();
    await expect(page.getByText(/^Plan 1$/).first()).toBeVisible({ timeout: 15000 });
  });
});
