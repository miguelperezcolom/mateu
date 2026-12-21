import { test, expect, Page } from '@playwright/test';

// ONE progress indicator per request. A slow first load, or a navigation to a screen with nothing on
// it yet, used to show the route's skeleton AND, 200 ms later, the veil with its spinner on top of it
// (3.0.19, reported on a real app behind Keycloak); a slow action showed the pressed button pulsing
// and, after 3 s, the veil and its spinner over it. The skeleton / the pressed control now ARE the
// indicator: under a skeleton the veil stays invisible (it still blocks a second click); under a busy
// button (a spinner inside it) there is no veil at all, and the rest of the screen stays usable.

/** Which progress indicators are on screen now: the veil (its spinner), the skeleton, the pre-boot loader. */
const indicators = (page: Page) => page.evaluate(() => {
  const visible = (el: Element) => {
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return false;
    let n: Element | null = el;
    while (n) {
      const cs = getComputedStyle(n);
      if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) < 0.05) return false;
      const root = n.getRootNode();
      n = n.parentElement ?? (root instanceof ShadowRoot ? root.host : null);
    }
    return true;
  };
  const found = { veil: 0, skeleton: 0, preboot: 0 };
  const walk = (root: Document | ShadowRoot) => {
    for (const el of Array.from(root.querySelectorAll('*'))) {
      if (el.classList.contains('loader-frame') && el.querySelector('.loader') && visible(el)) found.veil++;
      if (el.tagName.toLowerCase() === 'mateu-skeleton' && visible(el)) found.skeleton = 1;
      if (el.classList.contains('mateu-preboot') && visible(el)) found.preboot++;
      if (el.shadowRoot) walk(el.shadowRoot);
    }
  };
  walk(document);
  return found;
});

/** Samples the screen for `ms`: the most indicators seen at once, and whether any was seen at all. */
async function watch(page: Page, ms: number) {
  let most = 0;
  let any = false;
  const seen: string[] = [];
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const now = await indicators(page).catch(() => ({ veil: 0, skeleton: 0, preboot: 0 }));
    const kinds = Object.entries(now).filter(([, n]) => n > 0).map(([k, n]) => `${k}${n > 1 ? '×' + n : ''}`);
    const count = now.veil + now.skeleton + now.preboot;
    if (count > 0) any = true;
    if (count > most) most = count;
    if (kinds.length && seen.at(-1) !== kinds.join('+')) seen.push(kinds.join('+'));
    await page.waitForTimeout(100);
  }
  return { most, any, seen };
}

/** Holds back every Mateu call by `ms`, the way a slow backend does. */
async function slowBackend(page: Page, ms: number, only?: (body: string) => boolean) {
  await page.route('**/mateu/v3/**', async (route) => {
    if (!only || only(route.request().postData() || '')) await new Promise((r) => setTimeout(r, ms));
    await route.continue();
  });
}

test.describe('one loading indicator per request', () => {

  for (const route of ['/validation', '/app']) {
    test(`a slow first load of ${route} shows one indicator, never a spinner over the skeleton`, async ({ page }) => {
      await slowBackend(page, 2500);
      await page.goto(route, { waitUntil: 'commit' });
      const { most, any, seen } = await watch(page, 3500);
      expect(any, 'the wait is shown').toBe(true);
      expect(most, `indicators seen together: ${seen.join(' → ')}`).toBeLessThanOrEqual(1);
    });
  }

  test('a slow action shows it on the pressed button only, with no veil on top', async ({ page }) => {
    await page.goto('/overlays');
    await expect(page.locator('vaadin-button', { hasText: /open drawer/i }).first()).toBeVisible();
    await page.waitForTimeout(500);
    await slowBackend(page, 4000, (body) => !body.includes('"actionId":""'));
    const opener = page.locator('vaadin-button', { hasText: /open drawer/i }).first();
    await opener.click();
    await page.waitForTimeout(150);
    expect(await opener.getAttribute('data-mateu-pending'), 'the pressed control shows the wait').not.toBeNull();
    // the busy button: a spinner INSIDE the pressed control, its width kept
    expect(await opener.locator('.mateu-busy .mateu-busy-spinner').count(), 'a spinner inside the button').toBe(1);
    // nothing blocks the rest of the screen: no veil frame is mounted for this run
    const blocking = await page.evaluate(() => {
      const frames: string[] = [];
      const walk = (root: Document | ShadowRoot) => root.querySelectorAll('*').forEach((el) => {
        if (el.classList.contains('loader-frame') && (el as HTMLElement).style.pointerEvents === 'all') frames.push(el.className);
        if (el.shadowRoot) walk(el.shadowRoot);
      });
      walk(document);
      return frames;
    });
    expect(blocking, 'no veil blocks the screen while the button is busy').toEqual([]);
    const { most, seen } = await watch(page, 3600);
    expect(most, `indicators over the pressed control: ${seen.join(' → ')}`).toBe(0);
  });

});
