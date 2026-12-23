// Declarative archetypes: a class declaring component fields, composed by Mateu.
//
//   class Ops extends Dashboard { revenue = new MetricCard({...}); @panel("Notes") notes = new Text({...}) }
import { Component, DashboardPanel, EmptyState, HeroSection, ListingComponent, ResponsiveGrid, Scoreboard, VerticalLayout, type ListingColumn } from "./components.js";
import { colspan, label } from "./decorators.js";
import { mayReadField } from "../core/fieldAccess.js";
import { humanize } from "../core/naming.js";
import { viewFields } from "../core/reflection.js";
import { classMarker } from "./meta.js";

export interface PanelMarker {
  title?: string;
  subtitle?: string;
  colSpan?: number;
  rowSpan?: number;
  icon?: string;
  open?: boolean;
}

export function componentFields(instance: object): [string, Record<string, unknown>, Component][] {
  const out: [string, Record<string, unknown>, Component][] = [];
  for (const f of viewFields(instance.constructor)) {
    const value = (instance as Record<string, unknown>)[f.name];
    // drawn as a tile, it is still a field: the caller may not read every one
    if (value instanceof Component && mayReadField(f)) out.push([f.name, f.markers, value]);
  }
  return out;
}

export function panelTitle(name: string, markers: Record<string, unknown>, panel: PanelMarker): string {
  return panel.title || (markers["label"] as string) || humanize(name);
}

/** A dashboard landing page: MetricCard fields form a KPI band, @panel fields titled tiles. */
export abstract class Dashboard {
  static readonly mateuPageType = "dashboard";

  style(): string | null {
    return null;
  }
  columns(): number {
    return 0;
  }
  reorderable(): boolean {
    return false;
  }

  component(): Component {
    return composeDashboard(this, { columns: this.columns(), reorderable: this.reorderable() });
  }
}

/** The Dashboard composition of any instance's component fields — shared by the archetype and
 *  page inference (Java's DashboardComposer). */
export function composeDashboard(instance: object, options: { columns?: number; reorderable?: boolean } = {}): Component {
  const items: Component[] = [];
  let pending: Component[] = [];
  const flush = () => {
    if (pending.length) items.push(new Scoreboard({ metrics: pending }));
    pending = [];
  };
  for (const [name, markers, value] of componentFields(instance)) {
    if (value.wireType === "MetricCard") {
      pending.push(value);
      continue;
    }
    flush();
    const panel = markers["panel"] as PanelMarker | undefined;
    if (panel) {
      items.push(
        new DashboardPanel({ id: name, title: panelTitle(name, markers, panel), subtitle: panel.subtitle || undefined, colSpan: panel.colSpan ?? 1, rowSpan: panel.rowSpan ?? 1, content: value }),
      );
    } else items.push(value);
  }
  flush();
  const columns = options.columns ?? 0;
  return new ResponsiveGrid({
    columns: columns > 0 ? Array.from({ length: columns }, () => "minmax(0, 1fr)") : undefined,
    content: items,
    reorderable: options.reorderable || undefined,
    style: "align-items: stretch;",
  });
}

/** A welcome landing page: Button fields are the hero's CTAs, @panel fields highlight tiles. */
export abstract class Welcome {
  static readonly mateuPageType = "landing";

  style(): string | null {
    return null;
  }
  heroTitle(): string | undefined {
    return classMarker<string>(this.constructor, "title");
  }
  heroSubtitle(): string | undefined {
    return undefined;
  }
  heroImage(): string | undefined {
    return undefined;
  }

  component(): Component {
    return composeWelcome(this, { title: this.heroTitle(), subtitle: this.heroSubtitle(), image: this.heroImage() });
  }
}

/** The Welcome composition: Button fields are the hero's CTAs, the rest highlight tiles (Java's
 *  WelcomeComposer) — shared by the archetype and page inference. */
export function composeWelcome(instance: object, hero: { title?: string; subtitle?: string; image?: string }): Component {
  const ctas: Component[] = [];
  const tiles: Component[] = [];
  for (const [name, markers, value] of componentFields(instance)) {
    const panel = markers["panel"] as PanelMarker | undefined;
    if (value.wireType === "Button") ctas.push(value);
    else if (panel) tiles.push(new DashboardPanel({ id: name, title: panelTitle(name, markers, panel), subtitle: panel.subtitle || undefined, colSpan: panel.colSpan ?? 1, rowSpan: panel.rowSpan ?? 1, content: value }));
    else tiles.push(value);
  }
  const heroSection = new HeroSection({ title: hero.title, subtitle: hero.subtitle, image: hero.image, centered: true, children: ctas });
  return new VerticalLayout({ children: tiles.length ? [heroSection, new ResponsiveGrid({ content: tiles, style: "align-items: stretch;" })] : [heroSection] });
}

/** A status chip of a collection row (only its label travels: the chips joined with " · "). */
export interface CollectionBadge {
  label: string;
  color?: string;
}

/** A row of the collection listing, as the listing reads it. */
export type CollectionRow = Record<string, unknown> & { id: unknown; title: unknown; children?: CollectionRow[] };

interface CollectionWalk {
  rows: CollectionRow[];
  tree: boolean;
  selected: unknown;
  found: boolean;
}

/**
 * A collection-detail page (the Redwood "Collection Detail" template, Java's CollectionDetail):
 * navigation through a dataset — flat, or a hierarchy as soon as {@link childrenOf} gives a row
 * children — on the left, the selected item's detail on the right, re-rendered in place on every
 * selection. Implement `rows`, `idOf`, `titleOf` and `detail`.
 *
 * The collection is drawn by the one listing every renderer has (wire `Crud`, id `collection`):
 * its `list` layout for a flat dataset, its `tree` layout for a hierarchy. Opening a row is the
 * listing's `view`; {@link selectable} keeps a group node from opening. The page is a reflected
 * form: the Search field over one full-row component holding the list and the detail.
 */
export abstract class CollectionDetail<Row = unknown> {
  static readonly mateuPageType = "collection";
  /** The id the collection listing travels under (`data.collection`). */
  static readonly COLLECTION_ID = "collection";
  /** The state key the selection rides under: the renderers mark the open row from it. */
  static readonly SELECTED_ID_KEY = "_selectedId";
  /** The built-in actions the page advertises, in order. */
  static readonly ACTION_IDS = ["search", "view", "selectCollectionItem", "filterCollection"] as const;
  /** The action any field change fires (debounced): it re-renders with the search applied. */
  static readonly REFRESH_ACTION = "filterCollection";
  static readonly REFRESH_DEBOUNCE_MILLIS = 400;

  search: string | null = null;
  /** The selected row's id: state, never a field of the form. */
  _selectedId: string | null = null;
  /** The list and the detail, side by side (computed on every render, never state). */
  @colspan(2)
  @label("")
  collectionDetailPane = (): Component => this.pane();

  /** The (already filtered) rows to list, in display order — for a tree, the top-level rows. */
  abstract rows(search: string | null): Row[];
  abstract idOf(row: Row): unknown;
  abstract titleOf(row: Row): string;
  abstract detail(row: Row): Component;

  captionOf(_row: Row): string | null | undefined {
    return undefined;
  }
  badgesOf(_row: Row): CollectionBadge[] {
    return [];
  }
  listLabel(count: number): string {
    return count === 1 ? `${count} item` : `${count} items`;
  }
  listWidth(): string {
    return "24rem";
  }
  /** The rows under a row (empty for a flat dataset); any row with children makes it a tree. */
  childrenOf(_row: Row): Row[] {
    return [];
  }
  /** Whether a row can be opened to show its detail (a tree's group nodes answer false). */
  selectable(_row: Row): boolean {
    return true;
  }
  /** Whether a tree row matches the search: every word in its title or caption, any case. */
  matches(row: Row, searchText: string | null): boolean {
    if (searchText === null || searchText === undefined || !String(searchText).trim()) return true;
    const text = (String(this.titleOf(row)) + " " + String(this.captionOf(row) ?? "")).toLowerCase();
    return String(searchText).toLowerCase().split(/\s+/).filter(Boolean).every((w) => text.includes(w));
  }
  /** The header of the title column (blank: the list needs none). */
  titleLabel(): string {
    return "";
  }
  emptyDetail(): Component {
    return new EmptyState({ icon: "vaadin:list-select", title: "Select an item", description: "Pick an item from the list to see its detail.", style: "flex: 1; margin-top: 3rem;" });
  }

  /** Selects the row with that id (its detail renders on the next render). */
  select(itemId: unknown): void {
    this._selectedId = itemId === null || itemId === undefined ? null : String(itemId);
  }

  /** The collection's rows as the listing reads them (a listing's search answer). */
  collectionPage(): Record<string, unknown> {
    const rows = this.walk().rows;
    return { page: { searchSignature: "", pageSize: Math.max(rows.length, 1), pageNumber: 0, totalElements: rows.length, content: rows } };
  }

  private walk(): CollectionWalk {
    const out: CollectionWalk = { rows: [], tree: false, selected: undefined, found: false };
    const listRow = (row: Row, withChildren: boolean): CollectionRow => {
      const id = this.idOf(row);
      if (id !== null && id !== undefined && String(id) === this._selectedId) {
        out.found = true;
        out.selected = row;
      }
      const mapped: CollectionRow = { id, title: this.titleOf(row) };
      const caption = this.captionOf(row);
      if (caption !== null && caption !== undefined) mapped["caption"] = caption;
      const badges = this.badgesOf(row) ?? [];
      if (badges.length) mapped["badges"] = badges.map((b) => b.label).filter((l) => l !== null && l !== undefined).join(" · ");
      if (!this.selectable(row)) mapped["viewable"] = false;
      if (withChildren) mapped.children = [];
      return mapped;
    };
    const treeRow = (row: Row): CollectionRow | null => {
      const children = (this.childrenOf(row) ?? []).map(treeRow).filter((m): m is CollectionRow => m !== null);
      if (!children.length && !this.matches(row, this.search)) return null;
      const mapped = listRow(row, true);
      mapped.children!.push(...children);
      return mapped;
    };
    const roots = this.rows(this.search) ?? [];
    out.tree = roots.some((r) => (this.childrenOf(r) ?? []).length > 0);
    out.rows = roots.map((r) => (out.tree ? treeRow(r) : listRow(r, false))).filter((m): m is CollectionRow => m !== null);
    return out;
  }

  private pane(): Component {
    const { rows, tree, selected, found } = this.walk();
    const count = (rs: CollectionRow[]): number => rs.reduce((n, r) => n + 1 + count(r.children ?? []), 0);
    const has = (rs: CollectionRow[], key: string): boolean => rs.some((r) => key in r || has(r.children ?? [], key));
    // the first column is the row's title — the tree's expandable column — and OPENS the row
    const columns: ListingColumn[] = [{ id: "title", label: this.titleLabel(), dataType: "string", priority: 1, actionId: "view" }];
    if (has(rows, "caption")) columns.push({ id: "caption", label: "", dataType: "string", priority: 2 });
    if (has(rows, "badges")) columns.push({ id: "badges", label: "", dataType: "status", priority: 2 });
    const listing = new ListingComponent({
      id: CollectionDetail.COLLECTION_ID,
      // the counter is the listing's subtitle: the page already names what is listed
      subtitle: this.listLabel(count(rows)),
      searchable: false,
      // the column scrolls with the page, not inside the grid
      allRowsVisible: true,
      gridLayout: tree ? "tree" : "list",
      columns,
      style: "display: block; width: 100%;",
      slot: "list",
    });
    const detail = found ? this.detail(selected as Row) : this.emptyDetail();
    detail.slot = "detail";
    return new ResponsiveGrid({
      id: "collection-detail",
      columns: [this.listWidth(), "1fr"],
      stackBelow: "48rem",
      gridTemplateAreas: '"list detail"',
      content: [listing, detail],
    });
  }
}
