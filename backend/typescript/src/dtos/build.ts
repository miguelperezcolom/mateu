// Building wire objects. The wire's rule is "absent == default", but a few members default to a
// NON-zero value in the reference DTOs (Java records, the ports' models) and every server sends
// them: those defaults live here, applied by metadata type, so the wire this port sends is the
// same as the other three.

export const METADATA_DEFAULTS: Record<string, Record<string, unknown>> = {
  // the renderers walk an app's menu, also the one of an embedded list, which has no entries
  App: { layout: "SINGLE_SLOT", menu: [] },
  Card: { variants: ["outlined"] },
  CustomField: { colspan: 1 },
  HorizontalLayout: { spacing: true },
  FormLayout: { maxColumns: 2, autoResponsive: true, expandColumns: true },
  FormField: { stereotype: "regular", colspan: 1, optionsColumns: 1, sliderMax: 100 },
  Crud: {
    searchable: true,
    crudlType: "table",
    gridLayout: "auto",
    pageSize: 10,
    searchOnEnter: true,
    autoFocusOnSearchText: true,
    filtersLayout: "auto",
  },
  ProgressBar: { max: 1 },
  DashboardPanel: { colSpan: 1, rowSpan: 1 },
  FoldoutLayout: { orientation: "vertical" },
  ContentLayout: { asidePosition: "end" },
  Skeleton: { variant: "text" },
  Calendar: { view: "month" },
  ActionPanel: { label: "I want to…", maxPerCategory: 10 },
  RecordMerge: { mergeLabel: "Merge" },
  Popover: { trigger: "click" },
  Drawer: { position: "end" },
  Dialog: { closeButtonOnHeader: true },
  Badge: { pill: true },
};

export type Json = Record<string, unknown>;
/** A wire component / metadata while it is being built (typed by wire.ts at the edges). */
export type ComponentDto = Json;
export type ComponentMetadataDto = Json;

/** A metadata object of `type`, with that type's non-zero defaults under the given members. */
/** A `Code`'s members: each optional one only when it says something; an empty `before` (a new file) does. */
export function codeMembers(props: Record<string, unknown>): Record<string, unknown> {
  const said = (k: string, v: unknown) =>
    k === "firstLine" ? Number(v) > 1 : k === "notes" ? Array.isArray(v) && v.length > 0 : k === "code" || (v !== null && v !== false);
  const out: Json = { code: "", ...Object.fromEntries(Object.entries(props).filter(([k, v]) => v !== undefined && said(k, v))) };
  // a note says its last line only when it is another one, and its side and content only when it has them
  if (out["notes"]) {
    out["notes"] = (out["notes"] as Json[]).map((n) => {
      const line = Number(n["line"] ?? 0);
      const end = Number(n["endLine"] ?? 0);
      return stripUndefined({ line, endLine: end > 0 && end !== line ? end : undefined, side: n["side"] || undefined, content: n["content"] || undefined });
    });
  }
  return out;
}

export function meta(type: string, props: Json = {}): ComponentMetadataDto {
  const defaults = METADATA_DEFAULTS[type] ?? {};
  return { type, ...structuredClone(defaults), ...stripUndefined(props) };
}

export interface ClientOptions {
  id?: string;
  children?: ComponentDto[];
  style?: string;
  cssClasses?: string;
  slot?: string;
  sizing?: string;
}

/** A client-side component (the renderer draws it from its metadata). */
export function client(metadata: ComponentMetadataDto, options: ClientOptions = {}): ComponentDto {
  return stripUndefined({
    type: "ClientSide",
    metadata,
    id: options.id,
    children: options.children ?? [],
    style: options.style,
    cssClasses: options.cssClasses,
    slot: options.slot,
    sizing: options.sizing,
  });
}

export function stripUndefined<T extends Json>(o: T): T {
  for (const k of Object.keys(o)) if (o[k] === undefined) delete o[k];
  return o;
}

let counter = 0;
/** A generated component id (the corpus drops them: they differ by server and run). */
export function newId(): string {
  counter = (counter + 1) % 1_000_000_000;
  return `fe${Date.now().toString(36)}${counter.toString(36)}`;
}

/** A MessageInput's members: the optional ones travel only when they say something. */
export function messageInputMembers(props: Json): Json {
  const out = { ...props };
  for (const key of ["placeholder", "attachments", "busy", "stopActionId", "text"]) {
    if (out[key] === false || out[key] === undefined || out[key] === null) delete out[key];
  }
  return out;
}

/** A PlanningBoard's members: a block that says its time travels with a local date and time (`2027-01-04T08:10`),
 * and the board's hours travel only when they say something. */
export function planningBoardMembers(props: Json): Json {
  const time = (v: unknown) => (v ? String(v).slice(0, 5) : undefined);
  const moment = (date: unknown, at?: string) => (date && at ? `${String(date).slice(0, 10)}T${at}` : date);
  const out: Json = { ...props };
  if (Array.isArray(out["blocks"])) {
    out["blocks"] = (out["blocks"] as Json[]).map((block) => {
      const { startTime, endTime, ...rest } = block ?? {};
      const end = rest["end"] ?? (endTime ? rest["start"] : undefined);
      const moved = { ...rest, start: moment(rest["start"], time(startTime)), end: moment(end, time(endTime)) };
      return Object.fromEntries(Object.entries(moved).filter(([, v]) => v !== undefined));
    });
  }
  for (const key of ["slotMinutes", "dayStart", "dayEnd"]) {
    const value = key === "slotMinutes" ? out[key] : time(out[key]);
    if (value) out[key] = value;
    else delete out[key];
  }
  return out;
}

/** A MessageList's members (`props` already mapped): each message's optional members only when they say
 * something, and `input` as the metadata of a MessageInput. */
export function messageListMembers(props: Json): Json {
  const items = ((props["items"] as Json[] | undefined) ?? []).map((item) => {
    const out = { ...item };
    for (const key of ["id", "mine", "content", "actions", "writing"]) {
      const v = out[key];
      if (v === false || v === undefined || v === null || (Array.isArray(v) && !v.length)) delete out[key];
    }
    return out;
  });
  const input = props["input"] as Json | undefined;
  const emptyText = props["emptyText"] as string | undefined;
  return stripUndefined({
    ...props,
    items,
    input: input ? { ...((input["metadata"] as Json) ?? {}) } : undefined,
    emptyText: emptyText ?? undefined,
  });
}
