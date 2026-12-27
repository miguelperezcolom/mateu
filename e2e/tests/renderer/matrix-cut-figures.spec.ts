import { test, expect } from '@playwright/test';
import { rendererOf } from '../ux/renderers';

// The fixed heading of a matrix covers the days that scroll under it: with a 12 half covered, what
// was left to read was a 2. No figure may show only its end, wherever the scroll stops.
test('no figure of a matrix is half hidden by its fixed columns', async ({ page }, info) => {
  test.skip(!['ux-vaadin', 'ux-aura'].includes(info.project.name), 'the Vaadin matrix');
  await page.setViewportSize({ width: 320, height: 680 });
  await page.goto('/matrix-layers');
  const scroller = page.locator('mateu-matrix-grid .scroller');
  await expect(scroller.locator('td.cell').first()).toBeVisible();
  for (const back of [0, 43, 86, 170]) {
    await scroller.evaluate((e, b) => { e.scrollLeft = e.scrollWidth - e.clientWidth - b; }, back);
    await expect.poll(() => scroller.evaluate((e) => {
      const edge = e.querySelector('tbody th.rowhead')!.getBoundingClientRect().right;
      return [...e.querySelectorAll('tbody td.cell .value')].filter((v) => {
        const text = document.createRange();
        text.selectNodeContents(v);
        const { left, right } = text.getBoundingClientRect();
        return getComputedStyle(v).visibility !== 'hidden' && left < edge - 1 && right > edge + 1;
      }).map((v) => v.textContent);
    }), `scrolled ${back}px back from the end`).toEqual([]);
  }
});

/** The figures (and day headings) an edge of the scrolling part goes through, drawn. */
const halfRead = (e: Element) => {
  const from = e.querySelector('tbody .mv-rowhead')!.getBoundingClientRect().right;
  const to = e.getBoundingClientRect().left + e.clientLeft + e.clientWidth;
  return [...e.querySelectorAll('tbody td.mv-matrix-cell, thead tr:last-child th:not(.mv-rowhead)')].filter((v) => {
    const text = document.createRange();
    text.selectNodeContents(v);
    const { left, right } = text.getBoundingClientRect();
    const drawn = getComputedStyle(v).color !== 'rgba(0, 0, 0, 0)';
    return drawn && ((left < from - 1 && right > from + 1) || (left < to - 1 && right > to + 1));
  }).map((v) => v.textContent);
};

for (const width of [320, 390]) {
  test(`the matrix of the React renderers shows whole figures at ${width}`, async ({ page }, info) => {
    test.skip(!['ux-primer', 'ux-slds', 'ux-ui5'].includes(info.project.name), 'the React matrix');
    await page.setViewportSize({ width, height: 680 });
    await rendererOf(info).open(page, new URL('/matrix-layers', info.project.use.baseURL!).toString());
    const scroller = page.locator('.mv-matrix');
    await expect(scroller.locator('.mv-matrix-cell').first()).toBeVisible();
    const heading = () => scroller.locator('tbody .mv-rowhead').first().evaluate((e) => Math.round(e.getBoundingClientRect().left));
    const at = await heading();
    // at rest: whole columns up to the right edge, none of them blank
    expect(await scroller.locator('[data-cut]').count()).toBe(0);
    expect(await scroller.evaluate(halfRead)).toEqual([]);
    // …which would look like all of them: the edge says there are more
    await expect(page.locator('.mv-matrix-frame')).toHaveAttribute('data-more');
    for (const x of [20, 43, 86, 9999]) {
      await scroller.evaluate((e, left) => { e.scrollLeft = left; }, x);
      await expect.poll(() => scroller.evaluate(halfRead), `scrolled ${x}px`).toEqual([]);
      expect(await heading()).toBe(at); // the first column stays
    }
    await expect(page.locator('.mv-matrix-frame')).not.toHaveAttribute('data-more');
  });
}
