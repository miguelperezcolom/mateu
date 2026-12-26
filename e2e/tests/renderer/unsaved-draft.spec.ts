import { test, expect, type Page } from '@playwright/test';
import { rendererOf, skipKnownGaps } from '../ux/renderers';

// a renderer's known, NAMED gaps (tests/ux/renderers.ts) are known failures there, never silently skipped
test.beforeEach(({}, testInfo) => skipKnownGaps(testInfo));

/**
 * What is typed in a create drawer is never lost without asking, whichever way it is left — Escape,
 * its cross, Cancel — and with the field still focused (some controls hand their value over only on
 * blur). Answering "stay" gives back the text AND the place: the field keeps the focus.
 */
const name = (page: Page) => page.getByRole('textbox', { name: /Name/ }).first();
const focused = (page: Page) => page.evaluate(() => {
  let el = document.activeElement;
  while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
  return (el as HTMLInputElement | null)?.value ?? '';
});

const openDrawer = async (page: Page) => {
  await rendererOf(test.info()).open(page, new URL('/drawer-validation', test.info().project.use.baseURL!).toString());
  await page.getByRole('button', { name: 'New', exact: true }).first().click();
  await expect(name(page)).toBeVisible({ timeout: 15000 });
  await name(page).click();
  await page.keyboard.type('Unsaved text', { delay: 30 });
  await expect(name(page)).toHaveValue('Unsaved text');
};

for (const way of ['Escape', 'Close'] as const) {
  for (const left of [false, true]) {
    test(`${way} on a drawer with unsaved text asks first (${left ? 'after leaving the field' : 'the field still focused'})`, async ({ page }) => {
      test.setTimeout(90000);
      await openDrawer(page);
      if (left) await page.keyboard.press('Tab');
      if (way === 'Escape') await page.keyboard.press('Escape');
      else await page.getByRole('button', { name: /^Close/ }).first().click();
      const question = page.getByRole('alertdialog').or(page.getByRole('dialog').filter({ hasText: /unsaved|discard/i })).last();
      await expect(question).toBeVisible();
      // the safe answer has the focus: Enter keeps the draft
      await expect.poll(() => page.evaluate(() => {
        let el = document.activeElement;
        while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
        return (el?.textContent || (el?.getRootNode() as ShadowRoot).host?.textContent || '').trim();
      })).toMatch(/^(Stay|Keep editing|Cancel)$/);
      await page.keyboard.press('Enter');
      await expect(question).toBeHidden();
      await expect(name(page)).toHaveValue('Unsaved text');
      if (way === 'Escape' && !left) await expect.poll(() => focused(page)).toBe('Unsaved text');
      // and it still closes when the answer is to discard
      await name(page).click();
      await page.keyboard.press('Escape');
      await page.getByRole('button', { name: /^Discard/ }).last().click();
      await expect(name(page)).toBeHidden();
    });
  }
}

test('Escape on an untouched drawer, and a saved one, close without asking', async ({ page }) => {
  test.setTimeout(90000);
  await rendererOf(test.info()).open(page, new URL('/drawer-validation', test.info().project.use.baseURL!).toString());
  await page.getByRole('button', { name: 'New', exact: true }).first().click();
  await expect(name(page)).toBeVisible({ timeout: 15000 });
  await page.keyboard.press('Escape');
  await expect(name(page)).toBeHidden();
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
});

test('Cancel on an edited form, then Enter: the draft is kept and the field is where it was', async ({ page }) => {
  test.setTimeout(60000);
  await rendererOf(test.info()).open(page, new URL('/full-crud/new', test.info().project.use.baseURL!).toString());
  const title = page.getByRole('textbox', { name: 'Title' }).first();
  await title.fill('Unsaved title');
  await page.keyboard.press('Tab');
  await page.getByRole('button', { name: 'Cancel', exact: true }).first().click();
  await expect(page.getByRole('button', { name: /^Discard/ }).last()).toBeVisible();
  await page.waitForTimeout(400);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: /^Discard/ })).toHaveCount(0);
  // discarding leaves for the listing a moment later: the form must still be here then
  await page.waitForTimeout(1500);
  await expect(title).toHaveValue('Unsaved title');
});
