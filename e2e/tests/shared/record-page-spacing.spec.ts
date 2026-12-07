import { test, expect } from '@playwright/test';

/**
 * A back-office record page (the "record page spacing" report, 2026-12): zoned columns of property
 * lists keep a real gutter, a read-only grid's headers never break inside a word and its columns are
 * not crushed (the grid scrolls sideways instead), and a grid named like the section it opens does
 * not print that title a second time.
 *
 * Fixture: RecordPageForm (/record-page) — four @Zones of propertyList sections, a "Services" section
 * opening with a 13-column `services` grid, tabs below it.
 */

test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/record-page');
    await expect(page.locator('mateu-page')).toBeVisible();
    await expect(page.getByText('HOTEL ARBES/Prague').first()).toBeVisible();
});

test('zoned columns keep a gutter of at least 24px', async ({ page }) => {
    const gaps = await page.evaluate(() => {
        const deep = (root: Document | ShadowRoot, sel: string, out: Element[] = []) => {
            root.querySelectorAll('*').forEach((e) => {
                if (e.matches(sel)) out.push(e);
                if (e.shadowRoot) deep(e.shadowRoot, sel, out);
            });
            return out;
        };
        const cards = deep(document, '.mateu-section').map((c) => c.getBoundingClientRect())
            .filter((r) => r.width > 0);
        // the zoned row: the cards sharing the first card's top
        const row = cards.filter((r) => Math.abs(r.top - cards[0].top) < 4).sort((a, b) => a.left - b.left);
        return row.slice(1).map((r, i) => r.left - row[i].right);
    });
    expect(gaps).toHaveLength(3);
    for (const gap of gaps) expect(gap).toBeGreaterThanOrEqual(24);
});

test("no grid header breaks inside a word and the grid scrolls instead of crushing its columns", async ({ page }) => {
    const result = await page.evaluate(() => {
        const deep = (root: Document | ShadowRoot, sel: string, out: Element[] = []) => {
            root.querySelectorAll('*').forEach((e) => {
                if (e.matches(sel)) out.push(e);
                if (e.shadowRoot) deep(e.shadowRoot, sel, out);
            });
            return out;
        };
        const grid = deep(document, 'vaadin-grid').find((g) => (g as HTMLElement).offsetWidth > 0) as HTMLElement;
        const table = grid.shadowRoot!.querySelector('#table') as HTMLElement;
        const probe = document.createElement('span');
        probe.style.cssText = 'position:absolute;visibility:hidden;white-space:nowrap';
        document.body.appendChild(probe);
        const tooNarrow: string[] = [];
        let headers = 0;
        for (const cell of grid.querySelectorAll('vaadin-grid-cell-content')) {
            const header = cell.querySelector('[data-mateu-header], span') ?? cell;
            const text = (cell.textContent ?? '').trim();
            if (!text || !cell.assignedSlot?.closest('thead')) continue;
            headers++;
            probe.style.font = getComputedStyle(header).font;
            for (const word of text.split(/\s+/)) {
                probe.textContent = word;
                if (probe.getBoundingClientRect().width > (cell as HTMLElement).getBoundingClientRect().width + 1) tooNarrow.push(word);
            }
        }
        probe.remove();
        return { headers, tooNarrow, client: table.clientWidth, scroll: table.scrollWidth, overflowX: getComputedStyle(table).overflowX };
    });
    expect(result.headers).toBe(13);
    expect(result.tooNarrow).toEqual([]);
    expect(result.scroll).toBeGreaterThan(result.client);
    expect(['auto', 'scroll']).toContain(result.overflowX);
});

test('a grid named like the section it opens does not repeat its title', async ({ page }) => {
    const count = await page.evaluate(() => {
        let n = 0;
        const walk = (root: Document | ShadowRoot | Element) => {
            for (const el of Array.from(root.querySelectorAll('*'))) {
                if (el.closest('.page-toc, nav, aside')) continue;
                for (const node of Array.from(el.childNodes)) {
                    if (node.nodeType === Node.TEXT_NODE && node.textContent?.trim() === 'Services'
                        && (el as HTMLElement).offsetParent !== null) n++;
                }
                if (el.shadowRoot) walk(el.shadowRoot);
            }
        };
        walk(document);
        return n;
    });
    expect(count).toBe(1);
});
