// An audit trail on a view: the History button and its dialog (Java's Auditable, AuditEntry and
// AuditFilters; .NET's IAuditable, Python's Auditable). A Crud or a Listing declares one by
// answering `history(searchText, filters, pageable)`; Mateu adds the History action — a button on
// the listing's toolbar (and beside a plain listing's title) — which opens a dialog listing what it
// returns: searchable, filterable by AuditFilters, paged, grouped by save moment.
import { date, dateTime, groupBy, text } from "./decorators.js";
import type { Awaitable, ListingData, Pageable } from "./crud.js";

/** One field-level change of an audited record. The history groups the entries by `when` (every
 *  save writes its field changes with the same timestamp), so each group reads as ONE VERSION. */
export class AuditEntry {
  @groupBy() @dateTime() when: Date | null = null;
  @text() who: string | null = null;
  @text() action: string | null = null;
  @text() field: string | null = null;
  @text() oldValue: string | null = null;
  @text() newValue: string | null = null;

  constructor(when: Date | null = null, who: string | null = null, action: string | null = null, field: string | null = null, oldValue: string | null = null, newValue: string | null = null) {
    Object.assign(this, { when, who, action, field, oldValue, newValue });
  }
}

/** The history dialog's filters. */
export class AuditFilters {
  @date() dateFrom: Date | null = null;
  @date() dateTo: Date | null = null;
  @text() action: string | null = null;
  @text() field: string | null = null;
  @text() value: string | null = null;
}

/** A view with an audit trail (declare the method; `implements` is only for the compiler). */
export interface Auditable {
  history(searchText: string, filters: AuditFilters, pageable: Pageable): Awaitable<AuditEntry[] | ListingData<AuditEntry>>;
  /** The History button's label (default "History"). */
  historyLabel?(): string;
}

/** The action the History button dispatches. */
export const HISTORY_ACTION = "history";
/** The history dialog island's state marker: its `search` is the history's. */
export const AUDIT_ISLAND_MARKER = "_mateuAuditHistory";

/** Whether instances of `cls` expose an audit trail. */
export function isAuditable(cls: Function | undefined): boolean {
  return !!cls && typeof (cls.prototype as { history?: unknown })?.history === "function";
}

/** The History button's label: the view's own `historyLabel()`, else "History". */
export function historyLabel(instance: object | undefined): string {
  const own = (instance as { historyLabel?: () => string } | undefined)?.historyLabel;
  const label = typeof own === "function" ? own.call(instance) : undefined;
  return label && label.trim() ? label : "History";
}
