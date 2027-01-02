// The YAML components whose wire shape is not their authored members one to one — each mirrors the
// Java mapper that serves the same node (io.mateu.core.domain.out.fragmentmapper.mappers.*), so a
// definition-only page answers the same wire from Java and from this port. Found by the conformance
// matrix's backend contract diff (conformance/matrix/wire-diff.mjs): before, a slot component sent
// its slots in metadata (`content`, `master`/`detail`, `panels`, `rows`…) where Java sends children,
// a ButtonGroup arrived typed "ButtonGroup" (no renderer knows it), a Directory sent its RouteLinks
// as components, a KPI as "KPI" instead of the `Stat` every renderer draws.
import { client, meta, stripUndefined, type ComponentDto, type Json, planningBoardMembers } from "../dtos/build.js";
import { camelcasize } from "./naming.js";
import { flowCommands } from "./flowSteps.js";

type MapNode = (node: unknown) => ComponentDto;

export function isComponentNode(v: unknown): v is Json {
  return !!v && typeof v === "object" && !Array.isArray(v) && typeof (v as Json)["type"] === "string";
}

/** A node's envelope: what Java's ClientSideComponentDto carries beside the metadata. */
function envelope(n: Json): { id?: string; style?: string; cssClasses?: string; slot?: string } {
  return { id: n["id"] as string, style: n["style"] as string, cssClasses: n["cssClasses"] as string, slot: n["slot"] as string };
}

/** Java's Children.orEmptySlot: an absent slot is an empty Div, so the renderer's slot order holds. */
function slotOf(map: MapNode, v: unknown): ComponentDto {
  return isComponentNode(v) ? map(v) : client({ type: "Div" });
}

function list(v: unknown): unknown[] {
  return Array.isArray(v) ? v : [];
}

function blank(v: unknown): boolean {
  return v === undefined || v === null || (typeof v === "string" && v.trim() === "");
}

/** An IconKey name as Java's IconConverter writes it: `Invoice` → `vaadin:invoice`, `None` → "". */
export function iconKeyName(v: unknown): unknown {
  if (typeof v !== "string" || !/^[A-Z][A-Za-z0-9]*$/.test(v)) return v;
  if (v === "None") return "";
  if (v === "Chart3d") return "vaadin:chart-3d";
  return "vaadin:" + v.replace(/(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])/g, "-").toLowerCase();
}

/** A layout's `flexGrows` appended to its children's styles (Java's applyFlowGrows). */
function withFlexGrows(children: ComponentDto[], flexGrows: unknown): ComponentDto[] {
  if (!Array.isArray(flexGrows) || !flexGrows.length) return children;
  return children.map((c, i) => (i < flexGrows.length && c ? { ...c, style: ((c["style"] as string) ?? "") + `flex-grow: ${flexGrows[i]};` } : c));
}

/** The options of a menu a page carries in its content (Java's ContextMenuMapper.buildMenu). */
export function yamlMenu(map: MapNode, entries: unknown): Json[] {
  return list(entries)
    .filter((e): e is Json => !!e && typeof e === "object")
    .map((e) => {
      const type = e["type"];
      return stripUndefined({
        label: e["label"],
        component: isComponentNode(e["component"]) ? map(e["component"]) : undefined,
        path: e["path"] ?? (typeof e["label"] === "string" ? camelcasize(e["label"] as string) : e["label"]),
        visible: true,
        selected: e["selected"] === true || undefined,
        disabled: e["disabled"] === true || undefined,
        disabledOnClick: e["disabledOnClick"] === true || undefined,
        className: e["className"],
        itemData: e["itemData"],
        route: type === "RouteLink" ? e["route"] : undefined,
        actionId: type === "MethodLink" ? e["methodName"] : undefined,
        submenus: type === "Menu" ? yamlMenu(map, e["submenu"]) : undefined,
        separator: type === "MenuSeparator" || undefined,
      });
    });
}

/**
 * A ButtonGroup wherever it sits (Java's ButtonMapper.groupToDto): a `Button` whose `children` are
 * the group's buttons; a SPLIT group (a `primary`) is the primary button with `split` set; `items`
 * nest groups as submenus, an ActionSection's items carry its label as `section`, a MenuSeparator
 * sets `separatorBefore` on the next item. `member` maps a button the way its surface does.
 */
export function buttonGroupDto(group: Json, member: (b: Json) => Json): Json {
  const children: Json[] = list(group["buttons"]).filter(isComponentNode).map(member);
  addItems(list(group["items"]), undefined, member, children);
  let dto: Json;
  if (isComponentNode(group["primary"])) {
    const primary = group["primary"] as Json;
    dto = { ...member(primary), children, split: true, separatorBefore: group["separatorBefore"] === true || primary["separatorBefore"] === true || undefined };
  } else {
    dto = { type: "Button", label: group["label"], iconOnLeft: group["iconOnLeft"], iconOnRight: group["iconOnRight"], separatorBefore: group["separatorBefore"] === true || undefined, children };
  }
  for (const k of ["section", "visibleWhen", "enabledWhen", "disabledReason"]) if (!blank(group[k])) dto[k] = group[k];
  return stripUndefined(dto);
}

function addItems(items: unknown[], section: string | undefined, member: (b: Json) => Json, out: Json[]): void {
  let separator = false;
  for (const item of items) {
    if (!isComponentNode(item)) continue;
    if (item["type"] === "MenuSeparator") {
      separator = true;
      continue;
    }
    if (item["type"] === "ActionSection") {
      const nested: Json[] = [];
      addItems(list(item["items"]), blank(item["label"]) ? undefined : (item["label"] as string), member, nested);
      if (separator && nested.length) {
        nested[0] = { ...nested[0], separatorBefore: true };
        separator = false;
      }
      out.push(...nested);
      continue;
    }
    let dto: Json | undefined;
    if (item["type"] === "ButtonGroup") dto = buttonGroupDto(item, member);
    else if (item["type"] === "Button") dto = member(item);
    if (!dto) continue;
    dto = { ...dto };
    if (section && dto["section"] === undefined) dto["section"] = section;
    if (separator) dto["separatorBefore"] = true;
    separator = false;
    out.push(dto);
  }
}

/** A GridColumn's metadata (Java's GridColumnMapper): string/regular defaults, auto width, the alignment its data type implies. */
export function gridColumnMetadata(props: Json): Json {
  const dataType = (props["dataType"] as string) ?? "string";
  const stereotype = (props["stereotype"] as string) ?? "regular";
  let align = props["align"];
  if (blank(align)) {
    if (["integer", "number", "money"].includes(dataType) || stereotype === "money") align = "end";
    else if (dataType === "bool") align = "center";
    else align = undefined;
  }
  const empty = (v: unknown) => v === undefined || v === null || (typeof v === "object" && Object.keys(v as object).length === 0);
  return meta("GridColumn", {
    ...props,
    align,
    dataType,
    stereotype,
    autoWidth: props["autoWidth"] === true || props["width"] === undefined || props["width"] === null,
    line: typeof props["line"] === "number" && props["line"] > 1 ? props["line"] : undefined,
    tones: empty(props["tones"]) ? undefined : props["tones"],
    valueLabels: empty(props["valueLabels"]) ? undefined : props["valueLabels"],
  });
}

/** A data page as Java's DataPageDto carries it: the content and the total, nothing else. */
function dataPage(page: unknown, item: (x: unknown) => unknown): Json | undefined {
  if (!page || typeof page !== "object") return undefined;
  const p = page as Json;
  return stripUndefined({ content: list(p["content"]).map(item), totalElements: p["totalElements"] ?? 0 });
}

/** The keys of FormFieldDto Java writes from a YAML FormField that a raw pass-through would get wrong. */
function formFieldAttributes(n: Json): Json[] | undefined {
  const declared: Record<string, string> = {};
  const raw = n["attributes"];
  if (Array.isArray(raw)) for (const p of raw as Json[]) if (p && p["key"] !== undefined) declared[String(p["key"])] = String(p["value"] ?? "");
  if (raw && typeof raw === "object" && !Array.isArray(raw)) for (const [k, v] of Object.entries(raw as Json)) if (v !== null && v !== undefined) declared[k] = String(v);
  if (n["stereotype"] === "multilingual") {
    // the field's languages: the declared ones, else the application's (Java's MultilingualAttributes)
    const languages = (declared["languages"] ?? "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    delete declared["languages"];
    const ordered: Record<string, string> = {};
    for (const [k, v] of Object.entries(declared)) ordered[k] = v;
    ordered["languages"] = (languages.length ? languages : ["en"]).join(",");
    return Object.entries(ordered).map(([key, value]) => ({ key, value }));
  }
  const pairs = Object.entries(declared).map(([key, value]) => ({ key, value }));
  return pairs.length ? pairs : undefined;
}

/** The FormField members the YAML path rewrites (applied over the authored props). */
export function formFieldExtras(n: Json): Json {
  return {
    // FormFieldDto has no min/max: Java's FieldMapper never writes them
    min: undefined,
    max: undefined,
    style: n["style"],
    cssClasses: n["cssClasses"],
    attributes: formFieldAttributes(n),
  };
}

/** An authored action's steps on the wire: their commands, or one `Flow` command when the flow
 *  waits (core/flowSteps.ts). */
export function stepCommands(steps: Json[]): Json[] {
  return flowCommands(steps, stepCommand);
}

/** A step of an authored action as its wire command (Java's Step.toCommand). */
export function stepCommand(step: Json): Json {
  switch (step["type"]) {
    case "Navigate":
      return { type: "NavigateTo", data: step["route"] };
    case "RunAction":
      return { type: "RunAction", data: stripUndefined({ actionId: step["actionId"], parameters: step["parameters"] }) };
    case "Message":
      return { type: "ShowMessage", data: step };
    case "Emit":
      return { type: "DispatchEvent", data: stripUndefined({ eventName: step["event"], payload: step["payload"] ?? undefined }) };
    case "CloseOverlay":
      return stripUndefined({ type: "CloseModal", data: blank(step["event"]) ? undefined : stripUndefined({ eventName: step["event"], payload: step["payload"] ?? undefined }) });
    case "MarkClean":
      return { type: "MarkAsClean" };
    case "MarkDirty":
      return { type: "MarkAsDirty" };
    default:
      return { type: String(step["type"]), data: step };
  }
}

/**
 * The wire of a YAML node whose shape Java's mapper rewrites, or undefined to map it generically.
 * `map` maps a nested node; `member` maps a button as content does.
 */
export function mapSpecialYaml(n: Json, map: MapNode): ComponentDto | undefined {
  const type = String(n["type"]);
  const env = envelope(n);
  const pick = (keys: string[]) => {
    const out: Json = {};
    for (const k of keys) if (n[k] !== undefined && n[k] !== null) out[k] = n[k];
    return out;
  };
  switch (type) {
    case "Container":
    case "FullWidth":
    case "Scroller":
      return client({ type }, { ...env, children: [slotOf(map, n["content"])] });
    case "PlanningBoard": {
      const { type: _type, id: _id, style: _style, cssClasses: _css, slot: _slot, note: _note, ...members } = n;
      void [_type, _id, _style, _css, _slot, _note];
      return client(meta(type, planningBoardMembers(members)), env);
    }
    case "SplitLayout":
      return client(meta(type, pick(["orientation", "variant", "fullWidth", "masterWidth", "masterLabel"])), { ...env, children: [slotOf(map, n["master"]), slotOf(map, n["detail"])] });
    case "MasterDetailLayout": {
      const children = [isComponentNode(n["master"]) ? map(n["master"]) : (null as unknown as ComponentDto)];
      if (isComponentNode(n["detail"])) children.push(map(n["detail"]));
      return client(meta(type, pick(["orientation", "variant"])), { ...env, children });
    }
    case "AccordionLayout":
      return client(meta(type, pick(["variant"])), { ...env, children: list(n["panels"]).filter(isComponentNode).map(map) });
    case "AccordionPanel":
      return client(meta(type, pick(["label", "active", "disabled"])), { ...env, id: undefined, children: [slotOf(map, n["content"])] });
    case "Tab":
      return client(meta(type, { ...pick(["label", "active", "badge", "lazy"]), shortcut: blank(n["shortcut"]) ? undefined : n["shortcut"], routeKey: blank(n["routeKey"]) ? undefined : n["routeKey"] }), { ...env, id: undefined, children: [slotOf(map, n["content"])] });
    case "BoardLayout":
      return client({ type }, { ...env, children: list(n["rows"]).filter(isComponentNode).map(map) });
    case "BoardLayoutRow":
      return client({ type }, { ...env, id: undefined, children: list(n["content"]).filter(isComponentNode).map(map) });
    case "BoardLayoutItem":
      return client(meta(type, pick(["boardCols"])), { ...env, id: undefined, children: isComponentNode(n["content"]) ? [map(n["content"])] : [] });
    case "ConfirmDialog":
      return client(
        meta(type, {
          ...pick(["confirmActionId", "canCancel", "cancelActionId", "header", "canReject", "rejectActionId", "rejectText"]),
          // a neutral "OK" when none is declared (Java's ConfirmDialogMapper)
          confirmText: blank(n["confirmText"]) ? "OK" : n["confirmText"],
          openedCondition: n["openedCondition"] ?? "true",
        }),
        { ...env, children: isComponentNode(n["content"]) ? [map(n["content"])] : [] },
      );
    case "KPI":
      // a KPI on its own is a title/value pair: it travels as a Stat (Java's KPIMapper)
      return client(meta("Stat", { label: n["title"], value: n["text"] }), { ...env, id: undefined });
    case "AvatarGroup":
      return client(
        meta(type, {
          avatars: list(n["avatars"])
            .filter((a): a is Json => !!a && typeof a === "object")
            .map((a) => stripUndefined({ type: "Avatar", name: a["name"], abbreviation: a["abbreviation"], image: a["image"] })),
          maxItemsVisible: n["maxItemsVisible"],
        }),
        env,
      );
    case "Directory":
      return client(meta(type, { menu: yamlMenu(map, n["menu"]) }), env);
    case "ButtonGroup":
      return client(
        buttonGroupDto(n, (b) => map(b)["metadata"] as Json),
        { id: env.id },
      );
    case "Grid":
      return client(
        meta(type, {
          ...pick(["tree", "expanded", "size", "wrapCellContent", "compact", "noBorder", "noRowBorder", "columnBorders", "rowStripes", "vaadinGridCellBackground", "vaadinGridCellPadding"]),
          content: list(n["content"]).filter(isComponentNode).map(map),
          page: dataPage(n["page"], (x) => x),
        }),
        env,
      );
    case "VirtualList":
      return client(
        meta(type, {
          page: dataPage(n["page"] ?? {}, (x) => {
            // DataPageDto's content is untyped: the items travel without the ClientSide discriminator
            const { type: _t, ...rest } = map(x);
            void _t;
            return rest;
          }),
        }),
        env,
      );
    case "Icon":
      return client(meta(type, { icon: iconKeyName(n["icon"]) }), env);
    case "Details":
      return client(
        meta(type, {
          summary: isComponentNode(n["summary"]) ? map(n["summary"]) : undefined,
          content: isComponentNode(n["content"]) ? map(n["content"]) : undefined,
          opened: n["opened"] === true,
        }),
        env,
      );
    default:
      return undefined;
  }
}

/** A VerticalLayout's style, `overflow: hidden` added when it declares `hiddenOverflow` (Java's VerticalLayoutMapper.styleOf: the flag has no wire member). */
export function layoutStyle(type: string, props: Json, style: string | undefined): string | undefined {
  if (type !== "VerticalLayout" || props["hiddenOverflow"] !== true) return style;
  const own = (style ?? "").trim();
  return own === "" ? "overflow: hidden;" : `${own}${own.endsWith(";") ? " " : "; "}overflow: hidden;`;
}

/** Post-processing of the generically mapped layouts: Java's flexGrows / members it does not have. */
export function finishLayout(type: string, metadata: Json, children: ComponentDto[]): ComponentDto[] {
  if (type === "VerticalLayout") delete metadata["hiddenOverflow"];
  if (type === "HorizontalLayout" || type === "VerticalLayout") return withFlexGrows(children, metadata["flexGrows"]);
  return children;
}
