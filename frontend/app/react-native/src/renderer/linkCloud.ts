/**
 * The INLINE action panel (wire type `ActionPanel` with `inline: true`): a "link cloud" drawn in
 * the body of a record page — "Notes 3 · Payments 12 · Documents…" — instead of behind a trigger.
 * Same contract as the web renderers:
 *
 *  - one block per category (a heading and its links), in up to `columns` columns (3 by default),
 *    fewer when the screen is narrow, down to one;
 *  - within a block the POPULATED links come first (a count > 0 implies it; stable order
 *    otherwise), in bold with their count; the empty ones are dimmed;
 *  - at most `maxPerCategory` show per block (default 10), the rest behind "Show more (k)";
 *  - with "Hide empty" on, the empty links disappear, and so do the blocks left empty.
 *
 * A link dispatches its action exactly like an item of the overlay panel (the server may answer
 * with a Dialog or a Drawer). Client-side state only. Pure logic (no react-native import) so it
 * runs under `node --test`; the React web renderers (Primer / SLDS / UI5) use it too.
 */
import { maxPerCategoryOf, orderActions, type ActionPanelMeta } from './actionPanel.ts';

export interface LinkCloudMeta extends ActionPanelMeta {
  inline?: boolean;
  columns?: number | null;
}

export interface CloudLink {
  label: string;
  /** The count to show beside the label, '' when none. */
  countText: string;
  /** What a screen reader says: "Notes (3)". */
  a11yLabel: string;
  actionId: string;
  parameters?: Record<string, unknown>;
  populated: boolean;
  disabled: boolean;
}

export interface CloudBlock {
  /** Index of the category in the wire list — the stable key for its "show more" state. */
  index: number;
  title: string;
  links: CloudLink[];
  hiddenCount: number;
  moreLabel?: string;
}

export const DEFAULT_CLOUD_COLUMNS = 3;
/** The narrowest a column may get (px) before the cloud drops a column. */
export const MIN_CLOUD_COLUMN_WIDTH = 176;

export const isInlinePanel = (meta: Record<string, unknown> | null | undefined): boolean => meta?.['inline'] === true;

/** The optional heading ('' = none). */
export const cloudHeading = (meta: LinkCloudMeta): string => (meta.label ?? '').trim();

/** The columns to lay out in a given width: the asked-for ones (3 by default), fewer when narrow, at least 1. */
export const cloudColumnsFor = (meta: LinkCloudMeta, width?: number): number => {
  const asked = meta.columns != null && meta.columns > 0 ? Math.floor(meta.columns) : DEFAULT_CLOUD_COLUMNS;
  if (width == null || !(width > 0)) return asked;
  return Math.max(1, Math.min(asked, Math.floor(width / MIN_CLOUD_COLUMN_WIDTH)));
};

export interface CloudViewState {
  /** Blocks (by wire index) whose "Show more" was pressed. */
  expanded?: ReadonlySet<number>;
  hideEmpty?: boolean;
}

/** What the cloud shows for the given client-side state. */
export const linkCloudView = (meta: LinkCloudMeta, view: CloudViewState = {}): CloudBlock[] => {
  const max = maxPerCategoryOf(meta);
  const out: CloudBlock[] = [];
  (meta.categories ?? []).forEach((category, index) => {
    const items = (category.actions ?? []).map((a) => ({ ...a, populated: !!a.populated || (a.count ?? 0) > 0 }));
    let links: CloudLink[] = orderActions(items).map((a) => {
      const label = a.label ?? '';
      const countText = a.count != null && a.count > 0 ? String(a.count) : '';
      return {
        label,
        countText,
        a11yLabel: countText ? `${label} (${countText})` : label,
        actionId: a.actionId ?? '',
        ...(a.parameters ? { parameters: a.parameters } : {}),
        populated: a.populated,
        disabled: !!a.disabled,
      };
    });
    if (view.hideEmpty) links = links.filter((l) => l.populated);
    if (!links.length) return;
    const hiddenCount = view.expanded?.has(index) ? 0 : Math.max(0, links.length - max);
    out.push({
      index,
      title: category.title ?? '',
      links: hiddenCount ? links.slice(0, max) : links,
      hiddenCount,
      ...(hiddenCount ? { moreLabel: `Show more (${hiddenCount})` } : {}),
    });
  });
  return out;
};
