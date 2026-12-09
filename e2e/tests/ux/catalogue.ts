/**
 * The screens Layer A of the cross-renderer UX suite looks at (design/renderers/cross-renderer-ux-tests.md):
 * SUT routes (e2e/sut/modules/sample1) chosen to cover the surface — forms and every field type,
 * layouts, listings and CRUD, the archetypes (hero/welcome banners included: the Aura hero bug of
 * 2026-12-03 was an unreadable button on one), overlays and the app shells.
 */
export const CATALOGUE: string[] = [
  // forms & fields
  '/field-types',
  '/stereotypes',
  '/walk-fields',
  '/validation',
  '/plain-text',
  '/nullable-numbers',
  // layouts
  '/sections',
  '/tabs',
  '/accordion',
  '/zones',
  // long read-only values and a long section toolbar in two zones (the Aura "columns overlap" report)
  '/zones-dense',
  '/multi-column',
  '/walk-layout',
  '/compact',
  '/banners',
  '/kpi',
  // listings & CRUD
  '/simple-listing',
  '/capability-books',
  '/grouped-grid',
  '/bulk-actions',
  '/inline-books',
  // date matrices (wave 2): month × day strip, matrix editor, spreadsheet grid
  '/matrix-strip',
  '/matrix-editor',
  '/matrix-sheet',
  // hierarchical actions: a toolbar menu with sections/submenus, a selection-driven listing toolbar, row menus
  '/hierarchical-actions',
  '/hierarchical-actions-listing',
  // a dense read-only header over a grid with its bulk bar, and a listing drawing one (§4)
  '/backoffice/order/A-1001',
  '/backoffice/order-lines',
  // archetypes
  '/arch/welcome',
  '/arch/welcome-banner',
  '/arch/hero-search',
  '/arch/dashboard',
  '/arch/collection-detail',
  '/arch/general-overview',
  '/arch/item-overview',
  '/arch/foldout',
  '/arch/smart-search',
  '/arch/todo',
  '/arch/calendar',
  '/arch/data-management',
  '/arch/gantt',
  '/walk-wizard',
  // a crud record page with five sections (pinned header + index) under an app shell, and the same
  // under @App(pageWidth = FULL_WIDTH) — the 3.0.19 "white box over the grey canvas" report
  '/record-shell/tasks/r1',
  '/record-shell-wide/tasks/r1',
  // wave 1 §1–§3 (design/backoffice-components.md): parent columns once per order, icons by value,
  // tone rules, a summary band per currency — and the same listing in an app that is compact
  // everywhere (with the user's "Compact view" switch)
  '/order-lines',
  '/compact-app/orders',
  // overlays, status, shells
  '/overlays',
  '/status-demo',
  '/app',
  '/shell-left',
  '/shell-tiles',
];

/** The matrix each route is seen in. UX_MATRIX=full adds dark at phone width. */
export interface View { theme: 'light' | 'dark'; width: number }
export const VIEWS: View[] = process.env.UX_MATRIX === 'full'
  ? [{ theme: 'light', width: 1440 }, { theme: 'light', width: 390 }, { theme: 'dark', width: 1440 }, { theme: 'dark', width: 390 }]
  : [{ theme: 'light', width: 1440 }, { theme: 'light', width: 390 }, { theme: 'dark', width: 1440 }];
