import { test, expect, Page } from '@playwright/test';

/**
 * A collection-detail page is navigation through a dataset that may or may not have a hierarchy:
 * the collection is THE listing, drawn as a list or — rows with children — as a tree. Asserted by
 * role and name only, so the same file runs on every web renderer.
 *
 * Fixtures: sample1 HotelPortfolio (/arch/collection-detail-tree, Java: regions › countries › hotels,
 * groups only expand) and mvc-app1 specs/ui/cdtree (/yaml/collection-detail-tree, YAML template with
 * a tree Listing from /e2e-api/places/tree; the route is the selection).
 */

const T = 20000;

/** Marked as the open one: aria-selected (a treegrid row) or aria-current (a tree item, Primer's way). */
const expectMarked = async (page: Page, name: string) =>
  expect.poll(async () => {
    const n = node(page, name);
    return (await n.getAttribute('aria-selected')) === 'true' || !!(await n.getAttribute('aria-current'));
  }, { timeout: T }).toBe(true);

/** The tree, whatever the renderer calls it: a treegrid (a tree table) or a tree. */
const tree = (page: Page) => page.getByRole('treegrid').or(page.getByRole('tree')).first();

/** A node of the tree by its name. A tree item is looked for on the page: a web-component tree
 *  (UI5's ui5-tree) slots its items into the tree's shadow root, so they are not DOM descendants of
 *  the element with role tree — and a treeitem only exists inside a tree anyway. */
const node = (page: Page, name: string) =>
  tree(page).getByRole('row', { name: new RegExp(name) })
    .or(page.getByRole('treeitem', { name: new RegExp(name) }))
    .first();

test.describe('collection-detail over a tree, on any renderer', () => {
  test('Java: the hierarchy is a tree; a hotel opens its detail beside it and stays marked', async ({ page }) => {
    await page.goto('/arch/collection-detail-tree');
    await expect(tree(page)).toBeVisible({ timeout: T });
    // every group starts expanded: the leaves three levels down are on screen
    await expect(node(page, 'Riu Plaza Berlin')).toBeVisible({ timeout: T });
    await node(page, 'Riu Plaza Berlin').click();
    await expect(page.getByText('Hotel: Berlin · 357 rooms')).toBeVisible({ timeout: T });
    await expectMarked(page, 'Riu Plaza Berlin');
  });

  test('Java: a group only expands — opening it shows no detail', async ({ page }) => {
    await page.goto('/arch/collection-detail-tree');
    await expect(node(page, 'Germany')).toBeVisible({ timeout: T });
    await expect(node(page, 'Germany')).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByText(/^Hotel: /)).toHaveCount(0);
  });

  test('Java: the search keeps the ancestors of every match', async ({ page }) => {
    await page.goto('/arch/collection-detail-tree');
    await expect(node(page, 'Riu Cancún')).toBeVisible({ timeout: T });
    await page.getByRole('textbox', { name: 'Search' }).first().fill('berlin');
    await expect(node(page, 'Riu Cancún')).toHaveCount(0, { timeout: T });
    await expect(node(page, 'Germany')).toBeVisible();
    await expect(node(page, 'Riu Plaza Berlin')).toBeVisible();
  });

  test('YAML: a tree Listing in the template\'s list slot; a hotel opens its record route', async ({ page }) => {
    await page.goto('/yaml/collection-detail-tree');
    await expect(node(page, 'Riu Cancún')).toBeVisible({ timeout: T });
    await node(page, 'Riu Cancún').click();
    await expect(page).toHaveURL(/\/yaml\/collection-detail-tree\/cancun$/, { timeout: T });
    await expect(page.getByText('Hotel: Cancún · 569 rooms')).toBeVisible({ timeout: T });
    await expectMarked(page, 'Riu Cancún');
  });
});
