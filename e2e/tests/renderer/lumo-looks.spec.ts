import { test, expect } from '@playwright/test';

const looks = ['lagoon', 'ledger', 'lectura'] as const;

test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== 'ux-vaadin', 'Only the Vaadin Lumo entry loads these presets');
});

for (const scheme of ['light', 'dark'] as const) {
  test(`Lumo looks preserve sibling, classic and compact tokens in ${scheme}`, async ({ page }) => {
    // Explicit app choice must also win against the opposite OS preference.
    await page.emulateMedia({ colorScheme: scheme === 'light' ? 'dark' : 'light' });
    await page.goto('/');
    await expect(page.locator('style[data-mateu-look]')).toBeAttached();
    await page.evaluate(theme => document.documentElement.setAttribute('theme', theme), scheme);
    const ui = page.locator('mateu-ui').first();
    await expect(ui).toHaveAttribute('theme', scheme);
    const result = await ui.evaluate((host, names) => {
      const root = document.documentElement;
      const ux = document.createElement('mateu-ux');
      ux.setAttribute('theme', root.getAttribute('theme')!);
      document.body.append(ux);
      const tokens = (el: Element) => {
        const probe = document.createElement('span');
        probe.style.cssText = 'background:var(--lumo-primary-color);color:var(--vaadin-focus-ring-color)';
        (el.shadowRoot ?? el).appendChild(probe);
        const primary = getComputedStyle(probe).backgroundColor;
        const focus = getComputedStyle(probe).color;
        probe.remove();
        const css = getComputedStyle(el);
        const read = (key: string) => css.getPropertyValue('--' + key).trim();
        return {
          primary, focus, size: read('lumo-size-m'), font: read('lumo-font-family'),
          radius: read('lumo-border-radius-m'), attention: read('mateu-lagoon-attention'),
          padding: read('vaadin-grid-cell-padding'), digits: read('mateu-grid-numerals'),
          mark: read('mateu-grid-selection-mark'),
        };
      };
      const baseline = tokens(host);
      const sibling = tokens(ux);
      const outer = tokens(root);
      host.dataset.mateuLook = 'classic';
      const classic = tokens(host);
      const local = names.map(name => {
        host.dataset.mateuLook = name;
        return { host: tokens(host), sibling: tokens(ux), outer: tokens(root) };
      });
      const pages = names.map(name => {
        root.dataset.mateuLook = name;
        host.dataset.mateuLook = 'classic';
        const embedded = tokens(host);
        delete host.dataset.mateuLook;
        const inherited = tokens(host);
        root.dataset.mateuDensity = 'compact';
        const compact = tokens(host);
        delete root.dataset.mateuDensity;
        const overrides = names.map(other => {
          ux.dataset.mateuLook = other;
          return tokens(ux);
        });
        return { embedded, inherited, overrides, compact };
      });
      ux.remove();
      delete root.dataset.mateuLook;
      return { baseline, sibling, outer, classic, local, pages, restored: tokens(host) };
    }, looks);
    const colours = scheme === 'light'
      ? ['rgb(9, 103, 86)', 'rgb(48, 72, 160)', 'rgb(131, 63, 40)']
      : ['rgb(120, 220, 194)', 'rgb(175, 197, 255)', 'rgb(255, 192, 152)'];
    for (const [index, local] of result.local.entries()) {
      expect(local.host.primary).toBe(colours[index]);
      expect(local.host.focus).toBe(index === 0
        ? (scheme === 'light' ? 'rgb(184, 80, 32)' : 'rgb(255, 174, 132)')
        : colours[index]);
      expect(local.host.digits).toBe('tabular-nums');
      expect(local.sibling).toEqual(result.sibling);
      expect(local.outer).toEqual(result.outer);
      const scoped = result.pages[index];
      expect(scoped.embedded).toEqual(result.classic);
      expect(scoped.inherited).toEqual(local.host);
      expect(scoped.overrides).toEqual(result.local.map(item => item.host));
      expect(scoped.compact.size).toBe('1.35rem');
      expect(scoped.compact.primary).toBe(local.host.primary);
    }
    expect(result.restored).toEqual(result.baseline);
  });
}

test('Row metrics, selection and numerals follow the look on a live grid', async ({ page }) => {
  await page.goto('/');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => {
    const grid = document.createElement('vaadin-grid');
    const column = document.createElement('vaadin-grid-column');
    column.setAttribute('path', 'amount');
    grid.id = 'look-probe';
    grid.append(column);
    document.body.prepend(grid);
    Object.assign(grid, { items: [{ amount: '1,234.50 EUR' }] });
  });
  const grid = page.locator('#look-probe');
  const cell = grid.locator('[part~="first-row-cell"]').first();
  const content = grid.getByText('1,234.50 EUR', { exact: true }).first();
  await expect(cell).toBeVisible();
  const height = () => cell.evaluate(el => el.getBoundingClientRect().height);
  const original = await height();
  const select = (on: boolean) => grid.evaluate((el, on) => {
    const table = el as HTMLElement & { items: unknown[], selectedItems: unknown[] };
    table.selectedItems = on ? table.items : [];
  }, on);
  for (const look of looks) {
    await page.evaluate(name => document.documentElement.dataset.mateuLook = name, look);
    await expect(content).toHaveCSS('font-variant-numeric', 'tabular-nums');
    if (look === 'ledger') await expect.poll(height).toBeLessThan(original);
    if (look === 'lectura') await expect.poll(height).toBeGreaterThan(original);
    const width = await content.evaluate(el => el.clientWidth);
    await select(true);
    await expect(content).not.toHaveCSS('box-shadow', 'none');
    expect(await content.evaluate(el => el.clientWidth)).toBe(width);
    await select(false);
    await expect(content).toHaveCSS('box-shadow', 'none');
  }
  await page.evaluate(() => delete document.documentElement.dataset.mateuLook);
  await expect.poll(height).toBe(original);
});
