import { test, expect } from '@playwright/test';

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
