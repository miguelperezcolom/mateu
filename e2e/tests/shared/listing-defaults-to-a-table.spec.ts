import { test, expect } from '@playwright/test';

/**
 * A listing that declares no `gridLayout()` renders as a TABLE at the width of a desk, and as cards on a phone.
 *
 * <p>It used to be measured instead (total column weight against the available width) and came out
 * a table, a two-line list, cards or a master/detail split depending on the result: the same
 * screen looked like a different screen on a narrower window or once a column was added, and
 * nothing in the model said so. Two drawings are left, told apart by the window alone: the table, and
 * below 640px its rows as cards, so that no column is off the screen (one that needs its columns or
 * says `table` keeps the table and scrolls it inside its box).
 */

const isTable = async (page: import('@playwright/test').Page) =>
    page.evaluate(() => {
        const find = (root: ParentNode): Element | null => {
            for (const el of root.querySelectorAll('*')) {
                if (el.tagName === 'VAADIN-GRID') return el;
                const shadow = (el as HTMLElement & { shadowRoot: ShadowRoot | null }).shadowRoot;
                if (shadow) { const found = find(shadow); if (found) return found; }
            }
            return null;
        };
        return find(document) !== null;
    });

const pageScrollsSideways = async (page: import('@playwright/test').Page) =>
    page.evaluate(() =>
        document.documentElement.scrollWidth > document.documentElement.clientWidth);

for (const width of [1400, 900, 390]) {
    const table = width > 640;
    test(`an undeclared listing is ${table ? 'a table' : 'cards'} at ${width}px`, async ({ page }) => {
        await page.setViewportSize({ width, height: 700 });
        await page.goto('/items');
        await expect(page.locator('mateu-page')).toBeVisible();
        await expect(page.getByText('Widget A').first()).toBeVisible();
        await expect.poll(() => isTable(page)).toBe(table);
    });
}

test('a phone never scrolls the page sideways', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 700 });
    await page.goto('/items');
    await expect(page.getByText('Widget A').first()).toBeVisible();
    expect(await pageScrollsSideways(page)).toBe(false);
});
