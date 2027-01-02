// Turns a view class + instance into the Mateu component tree — the TypeScript analogue of Java's
// reflection mappers, .NET's ReflectionMapper and Python's mapper package. Same rules, same order,
// so the normalised wire is identical (held by the conformance corpus).
import { isRowActionType } from "../rowButtons.js";
import { ColumnAction, ColumnActionGroup } from "../../uidl/rowActions.js";
import type { LinkSupplier } from "../../uidl/components.js";
import { declaredSource, sourceForClient } from "../declaredSources.js";
import { Exporters } from "../export.js";
import type { RestDataSource } from "../restSources.js";
import { callerHolds, isLocked, leftEnabled, leftOpen, mayReadField, mayReadIn, readableState } from "../fieldAccess.js";
import { ofNestedForm } from "../nestedState.js";
import { gridRows, readable } from "../heldValues.js";
import { shuts } from "../editableNow.js";
import { contentSlotComponent, withServerResolution } from "../microfrontends.js";
import type { ContentSlotOptions } from "../../uidl/decorators.js";
import { lookMembers, lookOf } from "../actionEnablement.js";
import {
  badge as subresourceBadge,
  context as subresourceContext,
  EMBEDDED_MARKER,
  fieldClass,
  HIDE_TITLE_MARKER,
  INLINE_MARKER,
  isOrchestrator,
  isSubresource,
  LAZY_MARKER,
  markerOf as subresourceMarkerOf,
  place as placeSubresources,
  SCOPE_MARKER,
  seedState,
  unreadableContext,
  title as subresourceTitle,
} from "../subresources.js";
import { routedTabKey, shows } from "../routedTabs.js";
import { HOST_SAVE_MARKER, isLazyTab, LEVEL_MARKER, participatesInHostSave } from "../recordEditing.js";
import { client, meta, newId, stripUndefined, type ComponentDto, type Json, codeMembers, messageInputMembers, messageListMembers, planningBoardMembers } from "../../dtos/build.js";
import type { AccessGate, SectionMarker } from "../../uidl/decorators.js";
import { Button, Component, HorizontalLayout, Text } from "../../uidl/components.js";
import { supplier } from "../../uidl/suppliers.js";
import type { PageBanner } from "../../uidl/messages.js";
import { classMarker, metaOf } from "../../uidl/meta.js";
import { camelCase, humanize, humanizeConstant } from "../naming.js";
import {
  enumLabel, enumMembers,
  FieldInfo,
  isComponent,
  methodsWith,
  viewFields,
  type FieldType,
  type MethodInfo,
} from "../reflection.js";
import { currentRequest } from "../request.js";
import { Uploads, type FileUploadOptions } from "../uploads.js";
import * as scopeSeals from "../scopeSeals.js";
import { iconsWire, listingDataType, toneRulesWire } from "../crud.js";
import { normalizeRoute, typeName } from "../registry.js";
import { editedInPlace, VALIDATIONS_ATTRIBUTE } from "../rowEditing.js";
import { rowValidations } from "../validation.js";
import { keyFigure, rowCell, toWire } from "../values.js";
import { defaultGridLayout, offeredGridLayouts } from "../gridLayouts.js";

import type { TranslationRegistry } from "../translations.js";

export type Translator = (text: string) => string;

const COMPACT_STYLE =
  ";--vaadin-form-layout-row-spacing:0.2rem;--vaadin-form-layout-label-spacing:0.05rem;" +
  "--vaadin-card-padding:0.2rem 0.7rem;--vaadin-card-gap:0.15rem;" +
  "--lumo-size-xl:2.2rem;--lumo-size-l:1.8rem;--lumo-size-m:1.35rem;--lumo-size-s:1.2rem;" +
  "--lumo-size-xs:1.05rem;--lumo-space-xl:0.9rem;--lumo-space-l:0.45rem;--lumo-space-m:0.3rem;" +
  "--lumo-space-s:0.18rem;--lumo-space-xs:0.1rem;--lumo-line-height-m:1.15;" +
  "--mateu-label-font-size:var(--lumo-font-size-xs);--mateu-label-padding-bottom:1px;" +
  "--mateu-label-line-height:1.1;--mateu-compact:1;";

export const MORE_OPTIONS_LABEL = "More options";
const FOLD_WEIGHT_THRESHOLD = 16;
const FOLD_MIN_OPTIONAL = 4;
const TABS_MIN_SECTIONS = 5;
const TABS_WEIGHT_THRESHOLD = 30;
const RADIO_MAX_OPTIONS = 4;
const MAX_SINGLE_COLUMN_FIELDS = 6;
const WIDE_STEREOTYPES = new Set(["grid", "textarea", "richText", "html", "markdown"]);
const STICKY_SECTION_STYLE = "position: sticky; top: var(--mateu-sticky-top, 0.5rem); z-index: 2;";

export interface MapperOptions {
  translator?: Translator;
}

/** A section of a form: its title, its fields, its zone and its declaration. */
interface FormSection {
  title: string | null;
  fields: FieldInfo[];
  zone: string;
  marker: SectionMarker | null;
}

export const NESTED_ACTION_PREFIX = "nested-form-action-";

/** The tone the page gives to a key figure or a tab (`ToneSupplier`); undefined for none. */
const toneOf = (page: object | null | undefined, name: string): string | undefined => {
  const tone = page ? supplier<(name: string) => string | null | undefined>(page, "toneOf")?.(name) : undefined;
  return tone && tone !== "none" ? tone : undefined;
};

/** A multilingual value on the wire: language → text (kept whole in the state). */
export class MultilingualTexts {}

/** Whether a class is a plain data class rendered as a nested form. */
export function isNestedFormType(cls: Function): boolean {
  if (cls === Object || cls === Date || cls === Array || cls === Map) return false;
  if (isComponentClass(cls)) return false;
  if (classMarker(cls, "ui") !== undefined) return false;
  const p = cls.prototype as Record<string, unknown>;
  if (typeof p["component"] === "function" || typeof p["fetch"] === "function" || typeof p["search"] === "function") return false;
  return viewFields(cls).length > 0;
}

/** A bound overlay's Apply: its state written into the host's under `boundStatePath` (client-side). */
export const BOUND_APPLY = "bound-apply";
/** A bound overlay's Cancel: closed, nothing written (client-side). */
export const BOUND_CANCEL = "bound-cancel";

/** The host-state key prefix a bound overlay edits: `nestedPath` (`prices-`) + the bind, dots as dashes. */
export function boundStatePath(bind: string, nestedPath: string): string {
  return nestedPath + bind.trim().replace(/\./g, "-").replace(/^-+/, "");
}

export function isNestedFormField(f: FieldInfo): boolean {
  return !f.name.startsWith("_") && f.type.kind === "class" && isNestedFormType(f.type.cls);
}

/** The `${…}` reading a state key: bracket access for a prefixed key. */
export function stateExpression(key: string): string {
  if (/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(key)) return "${state." + key + "}";
  return "${state['" + key.replace(/\\/g, "\\\\").replace(/'/g, "\\'") + "']}";
}

export class Mapper {
  translator?: Translator;
  /** The translation catalogue (`${i18n.key}`), set by `createSyncHandler`. */
  translations?: TranslationRegistry;
  /** The registered file stores and the upload-ticket secret. */
  uploads?: Uploads;
  exporters = new Exporters();
  /** Whether this caller's saved listing views live on the server (AppDto.savedViewsOnServer). */
  savedViewsOnServer: () => boolean = () => false;
  /** The prefix the fields being mapped carry (`supplier-` inside an inline supplier). */
  prefix = "";
  level = 0;
  owners: Function[] = [];
  /** The keys of the tabs holding the form being mapped, outermost first (Java's
   *  `TabPaths.ENCLOSING_TAB_KEYS`): a strip inside the Conditions tab has `["conditions"]`. */
  tabKeys: string[] = [];
  /** Live UI push is on: the App says `agentPush: true` (set when the MCP push switch is on). */
  agentPushEnabled = false;
  /** Remote push is on: something sends the pushes (`pushSender`). */
  pushEnabled = false;

  /** Maps a tab's content with its key added to the enclosing tab keys (a tab without one adds none). */
  withinTab<T>(key: string | undefined, fn: () => T): T {
    if (!key || !key.trim()) return fn();
    const saved = this.tabKeys;
    this.tabKeys = [...saved, key];
    try {
      return fn();
    } finally {
      this.tabKeys = saved;
    }
  }

  nested<T>(prefix: string, level: number | undefined, owner: Function | undefined, fn: () => T): T {
    const saved = [this.prefix, this.level, this.owners] as const;
    this.prefix = prefix;
    if (level !== undefined) this.level = level;
    if (owner) this.owners = [...this.owners, owner];
    try {
      return fn();
    } finally {
      [this.prefix, this.level, this.owners] = [saved[0], saved[1], [...saved[2]]];
    }
  }

  constructor(options: MapperOptions = {}) {
    this.translator = options.translator;
  }

  /** A text as the request reads it: its `${i18n.…}` resolved, then the app's translator, then — a text that IS a key
   *  of the catalogue — that key's message (Java's DefaultTranslator). */
  T(text: string): string {
    const catalogue = typeof text === "string" ? this.translations : undefined;
    let said = catalogue ? catalogue.interpolate(text) : text;
    if (this.translator) {
      said = this.translator(said);
      if (catalogue && typeof said === "string") said = catalogue.interpolate(said);
    }
    return (catalogue?.hasTranslations() ? catalogue.message(said) : undefined) ?? said;
  }

  optT(text: string | null | undefined): string | undefined {
    return text === null || text === undefined ? undefined : this.T(text);
  }

  // ── Access ────────────────────────────────────────────────────────────────────────────────

  /** Whether the caller passes `gate` (Java's Authorizer): AND across dimensions, OR within each. */
  authorized(gate: AccessGate | undefined | null): boolean {
    return callerHolds(gate);
  }

  /** The security gate alone: a field failing it never reaches the wire, not even in state. */
  permitted(f: FieldInfo): boolean {
    return mayReadField(f);
  }

  /** Whether a field renders as a form field (header-hoisted and page pieces do not). */
  visible(f: FieldInfo): boolean {
    if (f.has("timestamp") || f.has("kpi") || f.has("aside") || f.has("headerBadge")) return false;
    if (f.has("pageAvatar") || f.has("pageHeader") || f.has("pageFooter") || f.has("stateOnly")) return false;
    const mode = currentRequest().crudMode;
    if (mode === "view" && f.has("hiddenInView")) return false;
    if (mode === "edit" && f.has("hiddenInEditor")) return false;
    if (mode === "new" && (f.has("hiddenInCreate") || isTechnicalId(f))) return false;
    return this.permitted(f);
  }

  // ── Fields ────────────────────────────────────────────────────────────────────────────────

  formColumns(cls: Function, fields?: FieldInfo[]): number {
    const declared = classMarker<{ columns?: number }>(cls, "formLayout")?.columns ?? 0;
    if (declared >= 1) return declared;
    if (classMarker(cls, "zones")) return 2;
    const counted = fields ?? viewFields(cls);
    return this.visibleFieldCount(counted) <= MAX_SINGLE_COLUMN_FIELDS ? 1 : 2;
  }

  private visibleFieldCount(fields: FieldInfo[], visiting: Set<Function> = new Set()): number {
    let count = 0;
    for (const f of fields) {
      if (!rendersInAnyForm(f)) continue;
      if (f.has("inline") && f.type.kind === "class" && !visiting.has(f.type.cls)) {
        count += this.visibleFieldCount(viewFields(f.type.cls), new Set([...visiting, f.type.cls]));
      } else count += 1;
    }
    return count;
  }

  labelsAside(cls: Function, fields: FieldInfo[], maxColumns: number): boolean {
    const mode = classMarker<{ labelsAside?: string }>(cls, "formLayout")?.labelsAside ?? "AUTO";
    if (mode !== "AUTO") return mode === "ASIDE";
    const declared = classMarker<{ columns?: number }>(cls, "formLayout")?.columns ?? 0;
    if (declared < 1 && !classMarker(cls, "zones")) return false;
    if (maxColumns !== 1 || fields.length < 6) return false;
    for (const f of fields) {
      const label = f.marker<string>("label") ?? humanize(f.name);
      if (label.length > 20) return false;
      const st = f.marker<string>("stereotype");
      if (st === "textarea" || st === "richText" || f.has("multiline")) return false;
      if (!["string", "bool", "integer", "number", "date", "dateTime", "enum"].includes(f.type.kind)) return false;
    }
    return true;
  }

  stereotypeOf(f: FieldInfo, plain: boolean, multiline: boolean, owner?: Function): string {
    const s = f.marker<string>("stereotype");
    if (s) return s;
    if (f.has("bulletedList")) return "bulletedList";
    if (f.has("multilingual")) return "multilingual";
    if (f.has("signature")) return "signature";
    if (f.has("photoCapture")) return "camera";
    if (f.has("fileUpload")) return "fileUpload";
    if (f.has("treeSelect")) return "treeSelect";
    if (f.has("password")) return "password";
    if (f.has("money")) return plain ? "plainText" : "money";
    if (f.has("restOptions")) return "select";
    if (f.has("lookup")) return "combobox";
    if (f.has("searchable")) return "searchable";
    if (f.type.kind === "list" && f.type.of.kind === "enum") return "multiSelect";
    if (f.has("sliderMin") || f.has("sliderMax")) return "slider";
    if (plain) return "plainText";
    if (f.type.kind === "enum") {
      if (f.has("useRadioButtons") || (owner && this.layoutInference(owner) && enumMembers(f.type.enum).length <= RADIO_MAX_OPTIONS)) {
        return "radio";
      }
      return "select";
    }
    if (multiline) return "textarea";
    return "regular";
  }

  inferDataType(t: FieldType, f?: FieldInfo, plain = false): string {
    switch (t.kind) {
      case "list":
        return "array";
      case "enum":
        return "string";
      case "bool":
        return "bool";
      case "integer":
        return "integer";
      case "number":
        return f?.has("money") && plain ? "money" : "number";
      case "date":
        return "date";
      case "dateTime":
        return "dateTime";
      case "time":
        return "time";
      default:
        return "string";
    }
  }

  layoutInference(cls: Function): boolean {
    return classMarker<boolean>(cls, "autoLayout") === true;
  }

  fieldOptions(f: FieldInfo, instance: object | null): Json[] {
    const supplier = instance as { options?: (field: string) => unknown[] } | null;
    if (supplier && typeof supplier.options === "function") {
      const supplied = supplier.options(f.name);
      if (supplied && supplied.length) return supplied.map((o) => this.asOption(o));
    }
    const e = f.type.kind === "enum" ? f.type.enum : f.type.kind === "list" && f.type.of.kind === "enum" ? f.type.of.enum : undefined;
    if (!e) return [];
    const labels = (f.marker<Record<string, string>>("enumLabels") ?? {}) as Record<string, string>;
    return enumMembers(e).map((m) => ({ value: m.name, label: this.T(labels[m.name] ?? enumLabel(m.name, m.value)) }));
  }

  asOption(o: unknown): Json {
    if (Array.isArray(o)) return { value: String(o[0]), label: String(o[1] ?? o[0]) };
    if (o && typeof o === "object") {
      const r = o as Json;
      // one whose value is an object says of it what the caller may read, as any other object that is sent
      const out: Json = { value: readable(this, undefined, r["value"], (same) => same), label: r["label"] ?? r["value"] };
      if (r["description"]) out["description"] = r["description"];
      if (Array.isArray(r["children"]) && r["children"].length) out["children"] = r["children"].map((c) => this.asOption(c));
      return out;
    }
    return { value: String(o), label: String(o) };
  }

  isReadOnlyField(f: FieldInfo, instance: object, readOnly: boolean): boolean {
    const mode = currentRequest().crudMode;
    return (
      readOnly ||
      f.has("readOnly") ||
      f.has("generatedValue") ||
      (f.has("editableOnlyWhenCreating") && mode !== "new") ||
      (mode === "edit" && isTechnicalId(f)) ||
      // locked for this request (Java's ReadOnlySupplier)
      Boolean(supplier<(n: string) => boolean>(instance, "isReadOnly")?.(f.name)) ||
      isLocked(f) ||
      !leftOpen(f, instance.constructor)
    );
  }

  mapField(f: FieldInfo, instance: object, readOnly = false, prefix = this.prefix): ComponentDto {
    const fieldId = prefix + f.name;
    const slot = f.marker<ContentSlotOptions>("contentSlot");
    if (slot) {
      // a hole for managed content: the field's value is irrelevant, the host resolves the slot
      return contentSlotComponent({ key: slot.key, fallback: slot.fallback, timeoutMs: slot.timeoutMs, degradeToClient: slot.degradeToClient, style: "width: 100%;" }, (s) => this.T(s));
    }
    if (this.gridRowType(f)) return this.mapGridField(f, instance, readOnly, prefix);
    // an orchestrator held by a field (a sub-listing): its own island
    if (isSubresource(f) || (isOrchestrator(fieldClass(f)) && !(instance instanceof fieldClass(f)!))) return this.mapOrchestratorField(f, instance, 1);
    if (isNestedFormField(f)) return this.mapNestedForm(f, instance, readOnly, shuts(this, instance, f)); // a lock on the section is one on all it holds
    const holder = this.mapHolderField(f, instance);
    if (holder) return holder;
    const text = f.marker<{ container: string; size: string; noMargins: boolean }>("text");
    if (text) {
      return client(
        meta("Text", {
          text: stateExpression(fieldId),
          container: text.container,
          size: text.size,
          noMargins: text.noMargins || undefined,
        }),
        { id: fieldId },
      );
    }
    const notice = f.marker<Json>("notice");
    if (notice) {
      return this.mapComponent({
        wireType: "Notice",
        text: `\${state.${fieldId}}`,
        theme: notice["theme"] ?? "info",
        icon: notice["icon"],
        slim: notice["slim"],
        fullWidth: notice["fullWidth"],
        actionLabel: notice["actionLabel"] ? this.T(String(notice["actionLabel"])) : undefined,
        actionId: notice["actionId"],
      } as unknown as Component);
    }
    // a LabelSupplier's non-empty answer wins over @label (Java's FieldMetadataExtractor.getLabel)
    const suppliedLabel = supplier<(n: string) => string | null | undefined>(instance, "labelOf")?.(f.name);
    const label = suppliedLabel ? suppliedLabel : this.T(f.marker<string>("label") ?? humanize(f.name));
    const required = f.has("required") || Boolean(supplier<(n: string) => boolean>(instance, "isRequired")?.(f.name));
    const ro = this.isReadOnlyField(f, instance, readOnly);
    const plain = f.has("plainText") || classMarker<boolean>(instance.constructor, "plainText") === true;
    const multiline = f.has("multiline");
    // a StereotypeSupplier's answer wins over the field's own (Java's FieldTypeMapper.getStereotype)
    const suppliedStereotype = supplier<(n: string) => string | null | undefined>(instance, "stereotypeOf")?.(f.name);
    const stereotype = suppliedStereotype ? suppliedStereotype : this.stereotypeOf(f, plain, multiline, instance.constructor);
    const suppliedDescription = supplier<(n: string) => string | null | undefined>(instance, "descriptionOf")?.(f.name);
    const suppliedStyle = supplier<(n: string) => string | null | undefined>(instance, "styleOf")?.(f.name);
    const suppliedColspan = supplier<(n: string) => number>(instance, "colspanOf")?.(f.name) ?? 0;
    const attributes: Json[] = [];
    const divStyle = f.marker<string>("divStyle");
    if (divStyle) attributes.push({ key: "divStyle", value: divStyle });
    const ml = f.marker<{ languages?: string[]; multiline?: boolean; autoTranslate?: boolean; translatable?: boolean }>("multilingual");
    if (ml) {
      attributes.push({ key: "languages", value: (ml.languages ?? ["en"]).join(",") });
      if (ml.multiline) attributes.push({ key: "multiline", value: "true" });
      if (ml.autoTranslate) attributes.push({ key: "autoTranslate", value: "true" });
      if (ml.translatable === false) attributes.push({ key: "translatable", value: "false" });
    }
    const fileUpload = f.marker<FileUploadOptions>("fileUpload");
    if (fileUpload) {
      // declared accept / maxBytes / multiple / storage, then — with a matching store and an
      // editable field — uploadUrl / uploadTicket (bound to the caller) / uploadDirect
      const multiple = fileUpload.multiple === true || f.type.kind === "list";
      attributes.push(...(this.uploads ?? new Uploads()).fieldAttributes(fileUpload, fieldId, multiple, ro, currentRequest().identity));
    }
    const style = suppliedStyle || f.marker<string>("fieldStyle") || f.marker<string>("style");
    // a READ-ONLY @status field reads as its badge, in the tones its mappings give each value
    // (Java's StandardFormFieldBuilder + StatusTones); an editable one stays the select it is
    const statusBadge = ro && f.has("status");
    const md = meta("FormField", {
      fieldId,
      dataType: statusBadge ? "status" : this.inferDataType(f.type, f, plain),
      label,
      stereotype,
      required: required || undefined,
      readOnly: ro || undefined,
      multiline: multiline || undefined,
      options: this.fieldOptions(f, instance),
      treeLeavesOnly: f.marker<{ leavesOnly: boolean }>("treeSelect")?.leavesOnly || undefined,
      allowCustomValue: f.has("allowCustomValue") || undefined,
      stepButtonsVisible: f.type.kind === "integer" || undefined,
      colspan: suppliedColspan > 0 ? suppliedColspan : (f.marker<number>("colspan") ?? 1),
      description: suppliedDescription ? suppliedDescription : f.has("help") ? this.T(f.marker<string>("help")!) : undefined,
      placeholder: f.has("placeholder") ? this.T(f.marker<string>("placeholder")!) : undefined,
      sliderMin: f.marker<number>("sliderMin"),
      sliderMax: f.marker<number>("sliderMax") ?? 100,
      remoteCoordinates: f.has("lookup") ? { action: `search-${fieldId}` } : undefined,
      attributes,
      optionsColumns: f.marker<number>("optionsLayout") ?? 1,
      style,
      autocomplete: this.inputPurpose(f.marker<string>("autocomplete"), stereotype, ro),
      fieldActions: this.fieldButtons(f),
      link: (instance as Partial<LinkSupplier> | undefined)?.link?.(fieldId) ?? f.marker<Json>("linkTo"),
      optionsSource: this.restOptionsOf(f),
      tones: statusBadge ? statusTonesOf(f) : undefined,
    });
    return client(md, { id: fieldId, style });
  }

  restOptionsOf(f: FieldInfo): Json | undefined {
    const spec = f.marker<Json>("restOptions");
    if (!spec) return undefined;
    // by reference, what is written here wins over the entry; inline, the method is GET
    return sourceForClient(declaredSource(spec, "GET"));
  }

  fieldButtons(f: FieldInfo): Json[] | undefined {
    const declared = f.marker<{ method: string; label?: string; icon?: string }[]>("fieldActions");
    if (!declared?.length) return undefined;
    const nesting = this.prefix ? NESTED_ACTION_PREFIX + this.prefix : "";
    return declared.map((a) =>
      stripUndefined({ actionId: `${nesting}fieldaction-${f.name}-${camelCase(a.method)}`, label: a.label ? this.T(a.label) : humanize(a.method), icon: a.icon || undefined }),
    );
  }

  inputPurpose(declared: string | undefined, stereotype: string, readOnly: boolean): string | undefined {
    if (declared && declared.trim()) return declared.trim();
    if (stereotype === "email" && !readOnly) return "email";
    return undefined;
  }

  nestedValue(instance: object, f: FieldInfo): object | null {
    let value = (instance as Json)[f.name] as object | null | undefined;
    if ((value === null || value === undefined) && f.type.kind === "class") {
      try {
        value = new (f.type.cls as new () => object)();
        (instance as Json)[f.name] = value;
      } catch {
        return null;
      }
    }
    return value ?? null;
  }

  /** A field whose TYPE is an orchestrator (a listing, a crud): an independent island — a MEDIATOR
   * app shell bound to the type, in a ServerSide wrapper seeded with the context — and, for a
   * `@subresource`, its title and help line above it (Java's EmbeddedOrchestratorFieldBuilder).
   * `currentTab` = [label, sub-resources in it, fields in it] when it sits in a tab. */
  mapOrchestratorField(f: FieldInfo, instance: object, maxColumns: number, currentTab?: [string, number, number]): ComponentDto {
    const cls = fieldClass(f)!;
    const marker = subresourceMarkerOf(f);
    const ui = classMarker<string>(cls, "ui");
    let route = ui !== undefined ? "/" + normalizeRoute(ui) : "";
    if (!route) {
      const entry = currentRequest().routing?.routes?.entries.find((e) => e.viewModel === typeName(cls) && !e.route.includes(":"));
      route = entry ? "/" + normalizeRoute(entry.route) : "";
    }
    if (!route) {
      if (!marker) {
        // the island would load route "" — the app's ROOT — and render the page inside itself
        // forever: fail where the cause is
        throw new Error(
          `${instance.constructor.name}.${f.name} embeds ${cls.name}, an orchestrator with no route of its own, so its island would load the app's root route and render the page inside itself forever. Give ${cls.name} a route (@ui("/…") or a routes.yaml entry), or declare the field @subresource.`,
        );
      }
      // a sub-resource needs no route of its own: its island is addressed by its type
      route = `/_subresource/${instance.constructor.name}/${camelCase(f.name)}`;
    }
    const inline = f.has("inline");
    let marked = `${route}?${EMBEDDED_MARKER}=1`;
    if (inline) marked += `&${INLINE_MARKER}=1`;
    // an island taking part in the host's save: its editor without Save / Cancel, its state posted
    // with the host's validated actions under this key
    const hostSaveKey = participatesInHostSave(f) ? this.prefix + f.name : undefined;
    if (hostSaveKey) marked += `&${HOST_SAVE_MARKER}=${hostSaveKey}`;
    const ctx = marker ? subresourceContext(f, instance) : {};
    if (marker) {
      marked += `&${HIDE_TITLE_MARKER}=1`;
      if (Object.keys(ctx).length) marked += `&${SCOPE_MARKER}=` + Object.keys(ctx).join(",");
      if (String(marker.load).toUpperCase() !== "EAGER") marked += `&${LAZY_MARKER}=1`;
    }

    const islandType = typeName(cls);
    const componentId = "_" + camelCase(f.name);
    const app = client(
      meta("App", {
        title: "",
        variant: "MEDIATOR",
        route,
        homeRoute: marked,
        homeConsumedRoute: route,
        homeServerSideType: islandType,
        serverSideType: islandType,
        rootRoute: "_empty",
        layout: "SINGLE_SLOT",
        style: "width: 100%;",
      }),
      { id: componentId + "_app", style: "width: 100%;" },
    );
    const initial: Json = { [EMBEDDED_MARKER]: true };
    if (inline) initial[INLINE_MARKER] = true;
    if (hostSaveKey) initial[HOST_SAVE_MARKER] = hostSaveKey;
    if (marker) Object.assign(initial, { [HIDE_TITLE_MARKER]: true }, ctx);
    const value = (instance as Json)[f.name];
    if (value && typeof value === "object") Object.assign(initial, seedState(value));
    // what the page fixes (its context and the values it seeded), sealed: the island's requests are
    // checked against it
    const seal = scopeSeals.issue(this.uploads, cls, scopeSeals.originOf(instance.constructor, f.name), scopeSeals.scopeOfInitial(initial), !!marker, instance, marker ? unreadableContext(f, instance) : []);
    if (seal) {
      marked += `&${scopeSeals.SEAL_MARKER}=${seal}`;
      initial[scopeSeals.SEAL_MARKER] = seal;
    }
    ((app as unknown as Json)["metadata"] as Json)["homeRoute"] = marked;
    const wrapper: ComponentDto = { type: "ServerSide", id: componentId, serverSideType: islandType, route: marked, children: [app], initialData: readableState(cls, initial, marker ? unreadableContext(f, instance) : []), actions: [], style: "width: 100%;" } as unknown as ComponentDto;
    let content: ComponentDto = wrapper;
    if (marker) {
      const heading = this.T(subresourceTitle(f));
      const pageTitle = this.T(classMarker<string>(instance.constructor, "title") ?? "");
      const showTitle =
        marker.showTitle &&
        !(currentTab && (heading.toLowerCase() === currentTab[0].toLowerCase() || (currentTab[1] === 1 && currentTab[2] === 1))) &&
        heading.toLowerCase() !== pageTitle.toLowerCase();
      const parts: ComponentDto[] = [];
      if (showTitle) parts.push(client(meta("Text", { text: heading, container: "h3", noMargins: true }), { style: "", cssClasses: "mateu-subresource-title" }));
      if (marker.help) {
        parts.push(
          client(meta("Text", { text: this.T(marker.help), container: "p", noMargins: true }), {
            style: "color: var(--lumo-secondary-text-color, #666); margin: 0 0 .5rem 0;",
            cssClasses: "mateu-subresource-help",
          }),
        );
      }
      if (parts.length) content = client(meta("VerticalLayout"), { children: [...parts, wrapper], style: "width: 100%; gap: .25rem;", cssClasses: "mateu-subresource" });
    }
    return client(meta("CustomField", { label: "", content, colspan: maxColumns }), { id: "fieldId", style: "width: 100%;" });
  }

  /**
   * A LAZY TAB's level (Java's EmbeddedOrchestratorFieldBuilder.lazyLevel): the nested form a field
   * holds, sent as an island loaded the first time it is shown. The island is addressed by the
   * level's type (its route is only a namespace), starts from the level's current values and takes
   * part in the host's save: the client posts its state under the field's path
   * (`_islands.conditions-allotment`), merged into the host's before the host is built.
   */
  mapLazyLevel(f: FieldInfo, instance: object): ComponentDto {
    const value = this.nestedValue(instance, f);
    const cls = value ? (value.constructor as Function) : fieldClass(f)!;
    const key = this.prefix + f.name;
    const route = `/_level/${instance.constructor.name}/${key}`;
    const marked = `${route}?${EMBEDDED_MARKER}=1&${LAZY_MARKER}=1&${LEVEL_MARKER}=1&${HOST_SAVE_MARKER}=${key}`;
    const islandType = typeName(cls);
    const componentId = "_level_" + key;
    const app = client(
      meta("App", {
        title: "",
        variant: "MEDIATOR",
        route,
        homeRoute: marked,
        homeConsumedRoute: route,
        homeServerSideType: islandType,
        serverSideType: islandType,
        layout: "SINGLE_SLOT",
        style: "width: 100%;",
      }),
      { id: componentId + "_app", style: "width: 100%;" },
    );
    // the level's current values: the island starts where the host is
    const initial: Json = { ...(value ? this.formInitialData(cls, value) : {}), [EMBEDDED_MARKER]: true, [LEVEL_MARKER]: true, [HOST_SAVE_MARKER]: key };
    return {
      type: "ServerSide",
      id: componentId,
      serverSideType: islandType,
      route: marked,
      children: [app],
      initialData: initial,
      actions: [{ id: "*" }],
      style: "width: 100%;",
    } as unknown as ComponentDto;
  }

  /** A field holding a nested data object (Java's NestedFormFieldBuilder). */
  mapNestedForm(f: FieldInfo, instance: object, readOnly: boolean, shut = false): ComponentDto {
    const type = (f.type as { cls: Function }).cls;
    if (this.owners.includes(type) || instance instanceof type) return client(meta("Div"), { id: f.name });
    const value = this.nestedValue(instance, f);
    const cls = value ? (value.constructor as Function) : type;
    const prefix = this.prefix + f.name + "-";
    const label = this.T(f.marker<string>("label") ?? humanize(f.name));
    if (f.has("inline")) {
      const inlineReadOnly = readOnly || shut || f.has("readOnly") || classMarker<boolean>(cls, "readOnly") === true;
      const owner = instance.constructor as Function;
      const maxColumns = sectionColumns(sectionOf(owner, f), this.formColumns(owner));
      const fields = viewFields(cls).filter((x) => this.visible(x) && (inlineReadOnly || !x.has("version")));
      const rows = this.nested(prefix, undefined, cls, () => this.formRows(this.mapFields(fields, value ?? {}, inlineReadOnly), maxColumns));
      const formLayout = client(meta("FormLayout", { maxColumns }), { children: rows });
      const body = client(meta("VerticalLayout"), { children: [formLayout], style: "width: 100%;" });
      return client(meta("CustomField", { label: "", content: body, colspan: maxColumns }), { id: f.name, style: "width: 100%;" });
    }
    // a sub-form's page is level 1 at any depth (Java's NestedFormFieldBuilder renders the nested
    // object as a view of its own, which starts over)
    const level = 1;
    const actionPrefix = NESTED_ACTION_PREFIX + prefix;
    const [content, toolbar, buttons, badges] = this.nested(prefix, level, cls, () => [
      value ? this.formCards(cls, value, shut) : [],
      this.offeredWith(cls, "toolbar").map((m) => ({ ...this.mapToolbarButton(m), actionId: actionPrefix + camelCase(m.name) })),
      this.offeredWith(cls, "button")
        .filter((m) => m.markers["toolbar"] === undefined && !forGridOf(m))
        .map((m) => ({ ...this.mapButton(m), actionId: actionPrefix + camelCase(m.name) })),
      value ? this.badges(cls, value) : [],
    ]);
    const page = client(meta("Page", { title: label, level, badges, toolbar, buttons }), { children: content });
    return client(meta("Card", { content: page, variants: ["outlined"] }), { id: f.name, style: "width: 100%;" });
  }

  /** The @toolbar / @button methods of the Inline() nested objects among a section's fields. */
  inlineTriggers(fields: FieldInfo[], instance: object): [ComponentDto[], ComponentDto[]] {
    const toolbar: ComponentDto[] = [];
    const footer: ComponentDto[] = [];
    for (const f of fields) {
      if (!(f.has("inline") && isNestedFormField(f))) continue;
      const type = (f.type as { cls: Function }).cls;
      if (this.owners.includes(type) || instance instanceof type) continue;
      const value = this.nestedValue(instance, f);
      const cls = value ? (value.constructor as Function) : type;
      const prefix = NESTED_ACTION_PREFIX + this.prefix + f.name + "-";
      for (const m of this.offeredWith(cls, "toolbar")) toolbar.push(this.sectionButton(prefix, m, "toolbar"));
      for (const m of this.offeredWith(cls, "button")) if (m.markers["toolbar"] === undefined && !forGridOf(m)) footer.push(this.sectionButton(prefix, m, "button"));
    }
    return [toolbar, footer];
  }

  private sectionButton(prefix: string, m: MethodInfo, kind: string): ComponentDto {
    const marker = m.markers[kind];
    const look = (m.markers["toolbar"] ?? {}) as Json;
    const label = typeof marker === "string" ? marker : ((marker as Json | undefined)?.["label"] as string) ?? humanize(m.name);
    const style = kind === "toolbar" ? (look["buttonStyle"] as string | undefined) : undefined;
    return client(
      meta("Button", {
        label: this.T(label),
        actionId: prefix + camelCase(m.name),
        color: "normal",
        size: "small",
        shortcut: (m.markers["shortcut"] as string) ?? ((m.markers["action"] as Json | undefined)?.["shortcut"] as string),
        buttonStyle: style && style !== "none" ? style : undefined,
        disabled: !this.authorized(m.markers["disabledUnless"] as AccessGate) || undefined,
        ...lookMembers(lookOf(m.markers), m.owner),
      }),
    );
  }

  /** A list of rows field: its row class, or null. */
  gridRowType(f: FieldInfo): Function | null {
    if (f.type.kind === "list" && f.type.of.kind === "class" && !isComponentClass(f.type.of.cls)) return f.type.of.cls;
    return null;
  }

  editorTypeOf(f: FieldInfo): string {
    if (f.has("lookup")) return "lookup";
    switch (f.type.kind) {
      case "enum":
        return "select";
      case "bool":
        return "boolean";
      case "integer":
        return "integer";
      case "number":
        return "number";
      case "date":
        return "date";
      case "dateTime":
        return "datetime";
      default:
        return f.has("money") ? "number" : "text";
    }
  }

  columnStereotypeOf(f: FieldInfo): string | undefined {
    if (f.has("primaryColumn")) return "primary";
    return f.has("money") ? "money" : undefined;
  }

  valueLabelsOf(t: FieldType): Json | undefined {
    if (t.kind !== "enum") return undefined;
    const out: Json = {};
    for (const m of enumMembers(t.enum)) out[m.name] = this.T(enumLabel(m.name, m.value));
    return out;
  }

  mapGridField(f: FieldInfo, instance: object, readOnly: boolean, prefix = ""): ComponentDto {
    // a @readOnly() list is a read-only grid (no editing column, no detail form)
    readOnly = readOnly || f.has("readOnly");
    const fieldId = prefix + f.name;
    const rowType = this.gridRowType(f)!;
    // declared (@inlineEditing()) or, with nothing declared, because the row is small
    const inline = !readOnly && editedInPlace(this, f);
    const checks = inline ? rowValidations(this, rowType) : [];
    const columns: ComponentDto[] = [];
    for (const c of viewFields(rowType)) {
      if (!this.visible(c)) continue;
      if (c.marker("hidden") === true) continue;
      if (c.type.kind === "list") continue;
      const editable = inline && !isRowActionType(c.type) && !(c.has("readOnly") || c.has("hiddenInEditor") || c.has("generatedValue"));
      const supplied = editable ? this.fieldOptions(c, instance).filter(() => c.type.kind !== "enum") : [];
      const primary = c.marker<{ caption?: string; leading?: string }>("primaryColumn");
      const dataType = listingDataType(c.type);
      columns.push(
        client(
          meta("GridColumn", {
            id: c.name,
            label: c.marker<string>("label") ?? humanize(c.name),
            // a list of rows inside a record reads like any listing: numbers to the end, dates in the
            // UI's locale, icons, tones and totals (Java's GridColumnBuilder)
            dataType,
            aggregate: c.marker<string>("aggregate"),
            icons: iconsWire(c.marker("iconFor")),
            toneWhen: toneRulesWire(c.marker("toneWhen")),
            editable: editable || undefined,
            editorType: editable ? (supplied.length ? "select" : this.editorTypeOf(c)) : undefined,
            editorOptions: editable ? (supplied.length ? supplied : c.type.kind === "enum" ? this.fieldOptions(c, null) : undefined) : undefined,
            stereotype: this.columnStereotypeOf(c) ?? "regular",
            captionPath: primary?.caption || undefined,
            leadingPath: primary?.leading || undefined,
            align: this.columnStereotypeOf(c) === "money" || dataType === "integer" || dataType === "number" ? "end" : dataType === "bool" ? "center" : undefined,
            autoWidth: true,
            valueLabels: this.valueLabelsOf(c.type),
          }),
          { id: c.name },
        ),
      );
    }
    if (!readOnly && !inline) {
      columns.push(
        client(meta("GridColumn", { id: "_select", label: "", dataType: "string", stereotype: "button", text: this.T("Edit"), actionId: `${fieldId}_select`, width: "3rem" }), {
          id: "_select",
        }),
      );
    }
    const selection = f.marker<{ method: string; shortcut: string }>("onRowSelected");
    const detail = { position: "right", columns: 0, minHeightWhenDetailVisible: "16rem", ...(f.marker<Json>("detailForm") ?? {}) } as Json;
    const detailPath = viewFields(rowType).find((c) => c.has("details"))?.name;
    const style = "min-width: 10rem; width: 100%;";
    const md = meta("FormField", {
      fieldId,
      dataType: "array",
      label: this.T(f.marker<string>("label") ?? humanize(f.name)),
      stereotype: "grid",
      readOnly: readOnly || undefined,
      columns,
      itemIdPath: "_rowNumber",
      inlineEditing: inline || undefined,
      rowsNotCreatable: (!readOnly && f.has("notCreatable")) || undefined,
      rowsNotDeletable: (!readOnly && f.has("notDeletable")) || undefined,
      // the cells' constraints, their conditions read on the row (Java's GridColumnBuilder)
      attributes: checks.length ? [{ key: VALIDATIONS_ATTRIBUTE, value: checks }] : undefined,
      colspan: f.marker<number>("colspan") ?? 1,
      style,
      sliderMax: 0,
      onItemSelectionActionId: selection
        ? prefix
          ? `nested-form-action-${prefix}${camelCase(selection.method)}`
          : camelCase(selection.method)
        : readOnly
          ? undefined
          : `${fieldId}_selected`,
      rowSelectionShortcut: selection?.shortcut || undefined,
      formPosition: detail["position"],
      formStyle: detail["style"],
      formTheme: detail["theme"],
      formColumns: (detail["columns"] as number) || this.formColumns(rowType),
      minHeightWhenDetailVisible: detail["minHeightWhenDetailVisible"],
      detailPath,
      useButtonForDetail: detailPath !== undefined || undefined,
      bulkActions: this.bulkActionsOf(f, instance, prefix),
    });
    return client(md, { id: fieldId, style });
  }

  /**
   * The grid's BULK BAR (design/backoffice-components.md §4): the `@button({ forGrid: <this field> })`
   * methods of the form that declares it, grouped and ordered like a button row; undefined when it
   * has none. Inside a nested form they run through the `nested-form-action-` scheme.
   */
  bulkActionsOf(f: FieldInfo, instance: object, prefix: string): Json[] | undefined {
    const methods = sortedByButtonOrder(methodsWith(instance.constructor as Function, "button").filter((m) => forGridOf(m) === f.name && this.authorized(m.markers["eyesOnly"] as AccessGate)));
    if (!methods.length) return undefined;
    const buttons = methods.map((m) => {
      const b = this.mapButton(m);
      return prefix ? { ...b, actionId: NESTED_ACTION_PREFIX + prefix + camelCase(m.name) } : b;
    });
    return groupedButtons(methods, buttons, "button");
  }

  /** A field holding a component (or a function returning one): its content, as a CustomField. */
  mapHolderField(f: FieldInfo, instance: object): ComponentDto | null {
    if (f.type.kind !== "component") return null;
    let value = (instance as Json)[f.name];
    if (typeof value === "function") value = (value as () => unknown).call(instance);
    if (value === null || value === undefined) return null;
    return client(meta("CustomField", { label: this.T(f.marker<string>("label") ?? humanize(f.name)), content: this.mapComponent(value as Component), colspan: f.marker<number>("colspan") ?? 1 }), {
      // the field's name when a rule of the view can hide it (`@hidden("…")`), which is what the rule says
      id: typeof f.marker("hidden") === "string" ? f.name : "fieldId",
    });
  }

  mapFields(fields: FieldInfo[], instance: object, readOnly: boolean, prefix = this.prefix): ComponentDto[] {
    const out: ComponentDto[] = [];
    for (const f of fields) {
      const hidden = (instance as { isHidden?: (n: string) => boolean }).isHidden;
      if (typeof hidden === "function" && hidden.call(instance, f.name)) continue;
      if (f.has("separatorBefore")) out.push(client(meta("Separator", { attributes: { "data-colspan": "2" } })));
      out.push(this.mapField(f, instance, readOnly, prefix));
    }
    return out;
  }

  formRows(fields: ComponentDto[], maxColumns = 2): ComponentDto[] {
    const rows: ComponentDto[] = [];
    let pending: ComponentDto[] = [];
    let used = 0;
    const flush = () => {
      if (pending.length) rows.push(client(meta("FormRow"), { children: pending }));
      pending = [];
      used = 0;
    };
    for (let field of fields) {
      field = this.widened(field, maxColumns);
      const m = (field as Json)["metadata"] as Json;
      if (m["type"] === "Separator") {
        m["attributes"] = { "data-colspan": String(maxColumns) };
        flush();
        rows.push(client(meta("FormRow"), { children: [field] }));
        continue;
      }
      const span = (m["colspan"] as number) || 1;
      if (pending.length && used + span > maxColumns) flush();
      pending.push(field);
      used += span;
      if (used >= maxColumns) flush();
    }
    flush();
    return rows;
  }

  private widened(field: ComponentDto, maxColumns: number): ComponentDto {
    const m = (field as Json)["metadata"] as Json;
    if (maxColumns > 1 && m["type"] === "FormField" && ((m["colspan"] as number) || 1) <= 1 && WIDE_STEREOTYPES.has(m["stereotype"] as string)) {
      m["colspan"] = maxColumns;
    }
    return field;
  }

  // ── Layout ────────────────────────────────────────────────────────────────────────────────

  /** The components of a view that holds nothing else: every field a component, with no marker of its own. Null
   *  when the view has any data, so it is a form. */
  bareComponents(cls: Function, instance: object): ComponentDto[] | null {
    const fields = viewFields(cls);
    if (!fields.length || !fields.every((f) => f.type.kind === "component" && Object.keys(f.markers).length === 0)) return null;
    const out: ComponentDto[] = [];
    for (const f of fields) {
      let value = this.permitted(f) ? (instance as Json)[f.name] : undefined;
      if (typeof value === "function") value = (value as () => unknown).call(instance);
      if (value) out.push(this.mapComponent(value as Component));
    }
    return out;
  }

  formCards(cls: Function, instance: object, readOnly = false, columnWidth?: string): ComponentDto[] {
    // the record shown read-only by a page that asked for it (a crud's view page, an editable view
    // in view mode) — not a class merely declaring readOnly: @foldoutDetail only draws record views
    const recordView = readOnly;
    readOnly = readOnly || classMarker<boolean>(cls, "readOnly") === true;
    // a row's buttons are not a field of its editor
    const fields = viewFields(cls).filter((f) => this.visible(f) && (readOnly || !f.has("version")) && !isRowActionType(f.type));
    // a form WITHOUT sections is one tab strip; with sections, a tab groups the fields of ITS
    // section only (Java's SectionFormRenderer → FormLayoutBuilder per section)
    if (!fields.some((f) => f.has("section")) && fields.some((f) => f.has("tab") || isSubresource(f))) {
      return [this.sectionCardWrapper(this.tabbedBody(cls, fields, instance, readOnly))];
    }
    const sections: FormSection[] = [];
    let current: string | null = null;
    let currentZone = "";
    let currentMarker: SectionMarker | null = null;
    for (const f of fields) {
      const sec = f.marker<SectionMarker>("section") ?? null;
      const startsNew = !sections.length || (sec !== null && (currentMarker === null || !sameSection(sec, currentMarker)));
      if (sec) {
        current = sec.caption;
        currentZone = sec.zone;
        currentMarker = sec;
      }
      if (startsNew) sections.push({ title: current, fields: [], zone: currentZone, marker: currentMarker });
      sections[sections.length - 1]!.fields.push(f);
    }
    const maxColumns = this.formColumns(cls);
    const aside = this.labelsAside(cls, fields, maxColumns);
    const declaredZones = classMarker<[string, string][]>(cls, "zones");
    if (declaredZones && sections.length > 1) return [this.buildZones(declaredZones, sections, instance, readOnly, cls)];
    // @foldoutDetail: the read-only record as an overview plus one foldout panel per remaining
    // section (zones win; editing and creating keep the regular form) — Java's FoldoutDetailRenderer
    const foldout = classMarker<FoldoutDetailMarker>(cls, "foldoutDetail");
    if (foldout && recordView && sections.length > 1) {
      const drawn = this.foldoutDetail(foldout, sections, instance, maxColumns);
      if (drawn) return [drawn];
    }
    if (classMarker<boolean>(cls, "foldedLayout") && sections.length > 1) {
      return [
        client(meta("HorizontalLayout", { spacing: true, wrap: true }), {
          children: sections.map((s) =>
            client(meta("Div"), {
              children: [
                this.sectionCard(s.title, this.mapFields(s.fields, instance, readOnly), s.marker, {
                  labelsAside: aside,
                  maxColumns,
                  titled: true,
                }),
              ],
              style: "flex: 1 1 20rem; min-width: min(20rem, 100%);",
            }),
          ),
        }),
      ];
    }
    if (this.preferTabs(cls, sections, readOnly)) return [this.tabsFromSections(sections, instance, readOnly, maxColumns)];
    const plan = this.foldPlan(cls, sections, readOnly);
    if (plan) return [this.foldedCard(plan[0], plan[1], instance, readOnly, maxColumns)];
    const titled = sections.length > 1;
    const cards = sections.map((s) => {
      const [toolbar, footer] = titled ? this.inlineTriggers(s.fields, instance) : [[], []];
      return this.sectionCard(s.title, this.mapFields(s.fields, instance, readOnly), s.marker, {
        labelsAside: aside,
        maxColumns: sectionColumns(s.marker, maxColumns),
        titled,
        columnWidth,
        body: this.tabbedSectionBody(cls, s.fields, instance, readOnly),
        toolbar,
        footer,
      });
    });
    if (titled) return [client(meta("VerticalLayout", { spacing: true }), { children: cards, style: "width: 100%;" })];
    return cards;
  }

  /**
   * `@foldoutDetail`: the record as a FoldoutLayout — the overview (the sections it names, else the
   * first one with something to show, each a property list headed by its title when there are
   * several) plus one panel per remaining section with content. Empty fields and the sections they
   * leave empty are left out; undefined when no section has content. Java's FoldoutDetailRenderer.
   */
  foldoutDetail(foldout: FoldoutDetailMarker, sections: FormSection[], instance: object, maxColumns: number): ComponentDto | undefined {
    const shown: [number, FormSection, FieldInfo[]][] = [];
    sections.forEach((s, i) => {
      const kept = s.fields.filter((f) => !foldoutEmpty(f, instance));
      if (kept.length) shown.push([i, s, kept]);
    });
    if (!shown.length) return undefined;
    const overview = foldout.overview.length ? foldout.overview.flatMap((t) => shown.filter((s) => s[1].title === t)) : [shown[0]!];
    const overviewChildren: ComponentDto[] = [];
    for (const [, s, fields] of overview) {
      if (overview.length > 1 && s.title && s.title.trim()) {
        overviewChildren.push(client(meta("Text", { text: this.T(s.title), container: "h5" }), { style: "margin: 0.5rem 0 0 0;" }));
      }
      overviewChildren.push(
        client(meta("VerticalLayout"), {
          children: [client(meta("VerticalLayout", { horizontalAlignment: "STRETCH" }), { children: this.mapFields(fields, instance, true).map(asPropertyRow), style: "width: 100%;" })],
          style: "width: 100%;",
        }),
      );
    }
    const overviewIds = new Set(overview.map((s) => s[0]));
    const children: ComponentDto[] = [slotted(singleOrStack(overviewChildren), "overview")];
    const infos: Json[] = [];
    for (const [i, s, fields] of shown) {
      if (overviewIds.has(i)) continue;
      const [toolbar, footer] = this.inlineTriggers(fields, instance);
      const body = client(meta("VerticalLayout"), {
        children: [client(meta("FormLayout", { maxColumns }), { children: this.formRows(this.mapFields(fields, instance, true), maxColumns) })],
        style: "width: 100%;",
      });
      const content = [...(toolbar.length ? [rightRow(toolbar)] : []), body, ...(footer.length ? [rightRow(footer)] : [])];
      children.push(slotted(singleOrStack(content), `panel-${infos.length}`));
      infos.push(stripUndefined({ title: s.title ? this.T(s.title) : s.title ?? undefined, open: !foldout.folded.includes(s.title ?? ""), width: panelWidthOf(s.marker, fields) }));
    }
    return client(meta("FoldoutLayout", { panels: infos, orientation: foldout.orientation }), { id: "_foldout", children });
  }

  /** The body of a section whose fields carry tabs (its untabbed fields + tab strip), else undefined. */
  private tabbedSectionBody(cls: Function, fields: FieldInfo[], instance: object, readOnly: boolean): ComponentDto | undefined {
    if (!fields.some((f) => f.has("tab") || isSubresource(f))) return undefined;
    const parts = this.tabbedBody(cls, fields, instance, readOnly);
    return parts.length === 1 ? parts[0]! : client(meta("VerticalLayout"), { children: parts, style: "width: 100%;" });
  }

  tabbedBody(cls: Function, allFields: FieldInfo[], instance: object, readOnly: boolean): ComponentDto[] {
    // every @subresource field (without its own @tab) moves into the tab it names
    const movable = allFields.filter((f) => isSubresource(f) && !f.has("tab"));
    const fields = allFields.filter((f) => !movable.includes(f));
    const first = fields.findIndex((f) => f.has("tab"));
    const untabbed = fields.slice(0, first < 0 ? fields.length : first);
    const tabbed = fields.slice(first < 0 ? fields.length : first);
    const out: ComponentDto[] = [];
    const maxColumns = this.formColumns(cls);
    if (untabbed.length) {
      out.push(client(meta("FormLayout", { maxColumns }), { children: this.formRows(this.mapFields(untabbed, instance, readOnly), maxColumns) }));
    }
    const groups = tabGroups(tabbed);
    placeSubresources(groups, movable);
    if (groups.length) out.push(this.tabLayout(cls, groups, instance, readOnly));
    return out;
  }

  tabLayout(cls: Function, groups: TabGroup[], instance: object, readOnly: boolean): ComponentDto {
    const maxColumns = this.formColumns(cls);
    // a tab whose `show` flag is off is not offered at all; the tab the URL names is the open one
    groups = groups.filter((g) => shows(g.show));
    const routedKey = routedTabKey(groups.map((g) => g.key), this.tabKeys);
    const tabs = groups.map((g) => {
      const label = this.T(g.name);
      const count = g.fields.filter(isSubresource).length;
      const lazy = isLazyTab(g.fields);
      // a lazy tab (load ON_OPEN): its nested levels are islands loaded when shown, after its
      // plain fields (Java's LazyTabs.content)
      const levels = lazy ? g.fields.filter((f) => isNestedFormField(f) && !isOrchestrator(fieldClass(f)) && !isSubresource(f) && !f.has("inline")) : [];
      const plain = g.fields.filter((f) => !levels.includes(f));
      const mapped: ComponentDto[] = [];
      // the strips inside this tab name it as their ancestor (a nested tab path in the URL)
      this.withinTab(g.key, () => {
        for (const f of plain) {
          // a sub-listing: an island in the tab (Java's EmbeddedOrchestratorFieldBuilder)
          if (isSubresource(f) || isOrchestrator(fieldClass(f))) mapped.push(this.mapOrchestratorField(f, instance, maxColumns, [label, count, g.fields.length]));
          else mapped.push(...this.mapFields([f], instance, readOnly));
        }
      });
      // a grid opening the tab and named like it would repeat the tab's title
      const fieldsOfTab = dropRepeatedGridLabel(mapped, label);
      let content: ComponentDto[] = plain.length || !levels.length ? [client(meta("FormLayout", { maxColumns }), { children: this.formRows(fieldsOfTab, maxColumns) })] : [];
      for (const f of levels) content.push(this.mapLazyLevel(f, instance));
      if (content.length > 1) content = [client(meta("VerticalLayout"), { children: content, style: "width: 100%;" })];
      return client(
        meta("Tab", {
          label,
          active: (routedKey !== undefined ? routedKey === g.key : g.open) || undefined,
          routeKey: g.key || undefined,
          badge: subresourceBadge(g.fields, instance),
          shortcut: g.shortcut || undefined,
          lazy: lazy || undefined,
          tone: (g.key ? toneOf(instance, g.key) : undefined) ?? toneOf(instance, label),
        }),
        { children: content },
      );
    });
    return client(meta("TabLayout", { groupRelationship: "alternative", adaptable: this.layoutInference(cls) || undefined }), {
      children: tabs,
      style: "width: 100%;",
    });
  }

  fieldWeight(cls: Function, f: FieldInfo): number {
    const plain = f.has("plainText") || classMarker<boolean>(cls, "plainText") === true;
    const st = this.stereotypeOf(f, plain, f.has("multiline"), cls);
    if (["textarea", "richText", "html", "markdown", "image", "uploadableImage"].includes(st)) return 4;
    if (st === "grid") return 6;
    if (st === "radio" || st === "checkbox") return 2;
    if (f.type.kind === "list" || f.type.kind === "component") return 6;
    return 1;
  }

  foldPlan(cls: Function, sections: FormSection[], readOnly: boolean): [FieldInfo[], FieldInfo[]] | null {
    if (!this.layoutInference(cls) || readOnly) return null;
    if (sections.length !== 1 || sections[0]!.title) return null;
    const fields = sections[0]!.fields;
    const total = fields.reduce((a, f) => a + this.fieldWeight(cls, f), 0);
    if (total <= FOLD_WEIGHT_THRESHOLD) return null;
    const main = fields.filter((f) => f.has("required"));
    const folded = fields.filter((f) => !f.has("required"));
    if (!main.length || folded.length < FOLD_MIN_OPTIONAL) return null;
    return [main, folded];
  }

  preferTabs(cls: Function, sections: FormSection[], readOnly: boolean): boolean {
    if (!this.layoutInference(cls) || !readOnly) return false;
    if (sections.length < TABS_MIN_SECTIONS) return false;
    if (sections.some((s) => s.fields.some((f) => f.marker<SectionMarker>("section")?.sticky))) return false;
    const total = sections.reduce((a, s) => a + s.fields.reduce((b, f) => b + this.fieldWeight(cls, f), 0), 0);
    return total >= TABS_WEIGHT_THRESHOLD;
  }

  foldedCard(main: FieldInfo[], folded: FieldInfo[], instance: object, readOnly: boolean, maxColumns: number): ComponentDto {
    const mainLayout = client(meta("FormLayout", { maxColumns }), { children: this.formRows(this.mapFields(main, instance, readOnly), maxColumns) });
    const foldedLayout = client(meta("FormLayout", { maxColumns }), {
      children: this.formRows(this.mapFields(folded, instance, readOnly), maxColumns),
    });
    const panel = client(meta("AccordionPanel", { label: MORE_OPTIONS_LABEL }), { children: [foldedLayout] });
    const accordion = client(meta("AccordionLayout"), { children: [panel] });
    const vlayout = client(meta("VerticalLayout"), { children: [mainLayout, accordion] });
    const div = client(meta("Div"), { id: "fieldId", children: [vlayout] });
    return client(meta("Card", { content: div }), { id: "fieldId" });
  }

  tabsFromSections(sections: FormSection[], instance: object, readOnly: boolean, maxColumns: number): ComponentDto {
    const tabs = sections.map((s, i) =>
      client(meta("Tab", { label: s.title ? this.T(s.title) : "", active: i === 0 || undefined }), {
        children: [client(meta("FormLayout", { maxColumns }), {
          children: this.formRows(dropRepeatedGridLabel(this.mapFields(s.fields, instance, readOnly), s.title ? this.T(s.title) : ""), maxColumns),
        })],
      }),
    );
    return client(meta("TabLayout", { groupRelationship: "alternative", adaptable: true }), { id: "_tabs", children: tabs });
  }

  buildZones(declared: [string, string][], sections: FormSection[], instance: object, readOnly: boolean, cls?: Function): ComponentDto {
    const cardOf = (s: FormSection) => {
      const [toolbar, footer] = this.inlineTriggers(s.fields, instance);
      return this.sectionCard(s.title, this.mapFields(s.fields, instance, readOnly), s.marker, {
        maxColumns: sectionColumns(s.marker, 2),
        titled: true,
        body: cls ? this.tabbedSectionBody(cls, s.fields, instance, readOnly) : undefined,
        toolbar,
        footer,
      });
    };
    const blocks: ComponentDto[] = [];
    let pending: FormSection[] = [];
    const flush = () => {
      if (pending.length) blocks.push(this.zonedRow(declared, pending, cardOf));
      pending = [];
    };
    for (const s of sections) {
      if (!s.zone.trim()) {
        flush();
        blocks.push(cardOf(s));
      } else pending.push(s);
    }
    flush();
    if (blocks.length === 1) return blocks[0]!;
    return client(meta("VerticalLayout", { spacing: true }), { children: blocks, style: "width: 100%;" });
  }

  private zonedRow(declared: [string, string][], sections: FormSection[], cardOf: (s: FormSection) => ComponentDto): ComponentDto {
    const column = (cards: ComponentDto[]) => client(meta("VerticalLayout", { spacing: true }), { children: cards, style: "min-width: 0;" });
    const columns: ComponentDto[] = [];
    const tracks: string[] = [];
    let remaining = sections;
    for (const [name, width] of declared) {
      const mine = remaining.filter((s) => s.zone === name);
      if (!mine.length) continue;
      remaining = remaining.filter((s) => s.zone !== name);
      columns.push(column(mine.map(cardOf)));
      tracks.push(width || "1fr");
    }
    if (remaining.length) {
      columns.push(column(remaining.map(cardOf)));
      tracks.push("1fr");
    }
    return client(meta("ResponsiveGrid", { gridTemplateColumns: proportionalZoneTracks(tracks).join(" "), gap: ZONE_GAP, stackBelow: "40rem" }), {
      children: columns,
      style: "width: 100%; align-items: start;",
    });
  }

  sectionCard(
    title: string | null,
    fields: ComponentDto[],
    section: SectionMarker | null,
    options: { labelsAside?: boolean; maxColumns?: number; titled?: boolean; columnWidth?: string; toolbar?: ComponentDto[]; footer?: ComponentDto[]; body?: ComponentDto } = {},
  ): ComponentDto {
    let toolbar = options.toolbar ?? [];
    let footer = options.footer ?? [];
    let titled = options.titled ?? false;
    const maxColumns = options.maxColumns ?? 2;
    // a grid opening a titled section and named like it would repeat the heading
    if (titled && title) fields = dropRepeatedGridLabel(fields, this.T(title));
    let body: ComponentDto;
    if (options.body) {
      body = options.body;
    } else if (section?.dense) {
      // a dense header: property cells (label above value), 4 per row unless declared, never aside
      const columns = section.columns >= 1 ? section.columns : DENSE_COLUMNS;
      body = client(meta("FormLayout", { maxColumns: columns, columnWidth: options.columnWidth }), {
        children: this.formRows(fields.map((f) => asPropertyCell(f)), columns),
      });
    } else if (section?.propertyList) {
      body = client(meta("VerticalLayout", { horizontalAlignment: "STRETCH" }), {
        children: fields.map((f) => asPropertyRow(f)),
        style: "width: 100%;",
      });
    } else {
      body = client(meta("FormLayout", { maxColumns, labelsAside: options.labelsAside || undefined, columnWidth: options.columnWidth }), {
        children: this.formRows(fields, maxColumns),
      });
    }
    if (section && (section.addAction || section.editAction || section.viewMoreAction)) {
      body = this.withAffordances(section, title, body, toolbar, footer);
      toolbar = [];
      footer = [];
      titled = false;
    }
    if (section?.frameless) {
      return client(meta("Div"), {
        children: [...(toolbar.length && title ? [this.titleRow(title, toolbar)] : []), body, ...(footer.length ? [footerRow(footer)] : [])],
        style: "flex: 1; min-width: 0; width:100%;" + (section.style || ""),
      });
    }
    const card = titled && title ? this.titledSectionCard(title, body, section, toolbar, footer) : this.sectionCardWrapper([body], section);
    return withSectionExtras(card, section);
  }

  private affordanceButton(kind: string, method: string, label: string): ComponentDto {
    const actionId = camelCase(method);
    return client(meta("Button", { label: this.T(label), actionId, buttonStyle: "tertiary", size: "small" }), { id: `${kind}-${actionId}` });
  }

  private withAffordances(section: SectionMarker, title: string | null, body: ComponentDto, toolbar: ComponentDto[], footer: ComponentDto[]): ComponentDto {
    const top = [...toolbar];
    if (section.addAction) top.push(this.affordanceButton("section-add", section.addAction, "Add"));
    if (section.editAction) top.push(this.affordanceButton("section-edit", section.editAction, "Edit"));
    const children: ComponentDto[] = [];
    if (top.length) {
      const heading = client(meta("Text", { text: title ? this.T(title) : "", container: "h3" }), { style: " flex: 1; margin: 0;" });
      children.push(client(meta("HorizontalLayout"), { children: [heading, ...top], style: "align-items: center; flex-wrap: wrap; width: 100%;" }));
    } else if (title) {
      children.push(client(meta("Text", { text: this.T(title), container: "h3" }), { style: " flex: 1; margin: 0;" }));
    }
    children.push(body);
    const bottom = [...footer];
    if (section.viewMoreAction) bottom.push(this.affordanceButton("section-view-more", section.viewMoreAction, "View more"));
    if (bottom.length) children.push(client(meta("HorizontalLayout"), { children: bottom, style: "justify-content: flex-end; width: 100%;" }));
    return client(meta("VerticalLayout"), { children, style: "width: 100%;" });
  }

  titleRow(title: string, toolbar: ComponentDto[]): ComponentDto {
    const heading = client(meta("Text", { text: this.T(title), container: "h3" }), { style: " flex: 1; margin: 0;" });
    if (!toolbar.length) return heading;
    return client(meta("HorizontalLayout", { spacing: true }), { children: [heading, ...toolbar], style: "align-items: center; flex-wrap: wrap; width: 100%;" });
  }

  private titledSectionCard(title: string, body: ComponentDto, section: SectionMarker | null, toolbar: ComponentDto[], footer: ComponentDto[]): ComponentDto {
    const heading = this.titleRow(title, toolbar);
    const inner = client(meta("VerticalLayout"), { children: [body], style: "width: 100%;" });
    const content = client(meta("VerticalLayout"), {
      children: [heading, inner, ...(footer.length ? [footerRow(footer)] : [])],
      style: section?.style || undefined,
    });
    return client(meta("Card", { content }), { cssClasses: "mateu-section", style: "flex: 1; min-width: 0; width:100%;" });
  }

  sectionCardWrapper(body: ComponentDto[], section: SectionMarker | null = null): ComponentDto {
    const vlayout = client(meta("VerticalLayout"), { children: body, style: "width: 100%;" + (section?.style ?? "") });
    const div = client(meta("Div"), { children: [vlayout], style: "flex: 1; min-width: 0; width:100%;" });
    return client(meta("Card", { content: div }), { cssClasses: "mateu-section" });
  }

  // ── State ─────────────────────────────────────────────────────────────────────────────────

  /** A form's field values as one map (they ride in initialData AND in the fragment state). */
  formInitialData(cls: Function, instance: object): Json {
    const out: Json = {};
    for (const f of viewFields(cls)) {
      if (!mayReadIn(instance.constructor, f)) continue;
      const value = (instance as Json)[f.name];
      const rowType = this.gridRowType(f);
      if (rowType) {
        out[f.name] = gridRows(this, f, value);
        continue;
      }
      if (f.type.kind === "component") continue;
      if (f.type.kind === "class") {
        if (value !== null && value !== undefined) {
          const held = (value as object).constructor as Function;
          out[f.name] = ofNestedForm(this.formInitialData(held, value as object), held);
        }
        continue;
      }
      if (value === null || value === undefined) {
        out[f.name] = null;
        continue;
      }
      if (typeof value === "function") continue;
      if (f.type.kind === "map") {
        if (f.has("multilingual")) {
          // a text per language travels whole, never flattened (Java leaves an empty one out)
          if (Object.keys(value as object).length) out[f.name] = Object.assign(Object.create(MultilingualTexts.prototype), value);
        } else out[f.name] = readable(this, f.type, value, (v) => v);
        continue;
      }
      out[f.name] = readable(this, f.type, value, (v) => toWire(f.type, v));
    }
    return out;
  }

  rowMap(rowType: Function, item: unknown): Json {
    const out: Json = {};
    for (const c of viewFields(rowType)) {
      if (!mayReadIn((item as object | null)?.constructor, c)) continue;
      const v = (item as Json | null)?.[c.name];
      // a row's buttons travel as they are
      if (v instanceof ColumnAction || v instanceof ColumnActionGroup) {
        out[c.name] = { ...v };
        continue;
      }
      out[c.name] = c.type.kind === "class" && v ? this.formInitialData(c.type.cls, v as object) : readable(this, c.type, v, (w) => rowCell(c.type, w));
    }
    return out;
  }

  // ── Page decorations ──────────────────────────────────────────────────────────────────────

  banners(cls: Function, instance: object): Json[] {
    // the banners the page supplies in code win over its @banner methods
    const supplied = supplier<() => PageBanner[] | null>(instance, "banners");
    if (supplied) {
      return (supplied() ?? []).map((b) => ({
        theme: b.theme,
        title: b.title,
        description: b.description || undefined,
        hasIcon: false,
        hasCloseButton: b.closeable ? true : undefined,
        timeoutSeconds: b.timeoutSeconds || undefined,
      }));
    }
    return this.offeredWith(cls, "banner").map((m) => {
      const a = m.markers["banner"] as Json;
      const ret = m.fn.call(instance);
      return {
        theme: a["theme"],
        title: a["title"],
        description: typeof ret === "string" ? ret : undefined,
        hasIcon: false,
        hasCloseButton: a["closeable"] ? true : undefined,
        timeoutSeconds: a["timeoutSeconds"] || undefined,
      };
    });
  }

  /** The methods of a kind the caller may see: what one says is a value like any other. */
  offeredWith(cls: Function, marker: string): MethodInfo[] {
    return methodsWith(cls, marker).filter((m) => this.authorized(m.markers["eyesOnly"] as AccessGate));
  }

  kpis(cls: Function, instance: object): Json[] {
    const out: Json[] = [];
    for (const m of this.offeredWith(cls, "kpi")) {
      const value = m.fn.call(instance);
      out.push({ type: "KPIDto", title: (m.markers["kpi"] as Json)["title"], ...keyFigure(value), tone: toneOf(instance, m.name) });
    }
    for (const f of viewFields(cls)) {
      const k = f.marker<Json>("kpi");
      // a field the caller may not read says nothing in the header either: its KPI, badge and
      // timestamp are its value (Java's PageMetadataExtractor)
      if (!k || !this.permitted(f)) continue;
      const value = (instance as Json)[f.name];
      out.push({ type: "KPIDto", title: k["title"], ...keyFigure(value, f), tone: toneOf(instance, f.name) });
    }
    return out;
  }

  badges(cls: Function, instance: object): Json[] {
    // the badges the page supplies in code win over its @headerBadge fields; a blank one is skipped
    const supplied = supplier<() => Component[] | null>(instance, "headerBadges");
    if (supplied) {
      return (supplied() ?? [])
        .map((b) => b as unknown as { text?: string; color?: string; pill?: boolean })
        .filter((b) => b && typeof b.text === "string" && b.text.trim())
        .map((b) => ({ type: "Badge", text: b.text, color: b.color || "normal", pill: b.pill || undefined }));
    }
    const out: Json[] = [];
    for (const f of viewFields(cls)) {
      const hb = f.marker<{ label?: string; color?: string }>("headerBadge");
      if (!hb || !this.permitted(f)) continue;
      const value = (instance as Json)[f.name];
      let text: string | undefined;
      if (f.type.kind === "bool") text = value === true ? hb.label || f.marker<string>("label") || humanize(f.name) : undefined;
      else text = value === null || value === undefined ? undefined : String(toWire(f.type, value));
      if (!text || !text.trim()) continue;
      out.push({ type: "Badge", text, color: hb.color, pill: true });
    }
    return out;
  }

  fabs(cls: Function): Json[] {
    const out: Json[] = [];
    for (const m of this.offeredWith(cls, "fab")) {
      const a = m.markers["fab"] as Json;
      out.push({
        icon: a["icon"],
        actionId: camelCase(m.name),
        label: (a["label"] as string) || humanize(m.name),
        order: (a["order"] as number) ?? 0,
        buttonStyle: (a["buttonStyle"] as string) || "primary",
      });
    }
    out.sort((a, b) => (a["order"] as number) - (b["order"] as number));
    for (const f of out) delete f["order"];
    return out;
  }

  timestampOf(cls: Function, instance: object): string | undefined {
    for (const f of viewFields(cls)) {
      const prefix = f.marker<string>("timestamp");
      if (prefix === undefined) continue;
      if (!this.permitted(f)) return undefined;
      const value = (instance as Json)[f.name];
      if (value === null || value === undefined) return undefined;
      const text = String(toWire(f.type, value));
      return prefix ? `${prefix} ${text}` : text;
    }
    return undefined;
  }

  mapRules(cls: Function, instance: object, fields: FieldInfo[] = viewFields(cls)): Json[] {
    const rules: Json[] = [...(classMarker<Json[]>(cls, "rules") ?? [])];
    // in Java's order: what is disabled, then what is hidden
    for (const f of fields) {
      const disabled = f.marker("disabled");
      if (disabled !== undefined || !leftEnabled(f)) {
        // @disabled("state.x == 'y'") disables while the expression holds
        const expression = typeof disabled === "string" && disabled ? disabled : "true";
        rules.push({ filter: "true", action: "SetDataValue", fieldName: f.name, fieldAttribute: "disabled", expression, result: "Continue" });
      }
    }
    // fields the form disables for this request (Java's DisabledSupplier → a disabled rule)
    const disabledBy = supplier<(n: string) => boolean>(instance, "isDisabled");
    if (disabledBy) {
      for (const f of fields) {
        if (disabledBy(f.name)) rules.push({ filter: "true", action: "SetDataValue", fieldName: f.name, fieldAttribute: "disabled", expression: "true", result: "Continue" });
      }
    }
    for (const f of fields) {
      const hidden = f.marker("hidden");
      if (typeof hidden === "string" && hidden) {
        rules.push({ filter: "true", action: "SetDataValue", fieldName: f.name, fieldAttribute: "hidden", expression: hidden, result: "Continue" });
      }
    }
    const ruleSupplier = instance as { rules?: () => Json[] };
    if (typeof ruleSupplier.rules === "function") rules.push(...ruleSupplier.rules().map((r) => ({ result: "Continue", ...r })));
    return rules;
  }

  /** The view's triggers (subscriptions, auto save) and the name it emits under. */
  eventsOf(cls: Function): { triggers: Json[]; emits?: string } {
    const triggers: Json[] = [];
    for (const t of classMarker<Json[]>(cls, "triggers") ?? []) triggers.push(triggerWire(t));
    for (const s of classMarker<Json[]>(cls, "subscribeTo") ?? []) {
      triggers.push({
        type: "OnCustomEvent",
        eventName: s["event"],
        actionId: camelCase(String(s["action"])),
        source: s["source"] ?? "DOCUMENT",
        from: s["from"] || undefined,
        condition: s["condition"] || undefined,
      });
    }
    const autoSave = classMarker<{ debounceMillis: number; action: string }>(cls, "autoSave");
    if (autoSave) triggers.push({ type: "AutoSave", actionId: camelCase(autoSave.action), debounceMillis: autoSave.debounceMillis });
    return { triggers, emits: classMarker<string>(cls, "emits") };
  }

  // ── Buttons ───────────────────────────────────────────────────────────────────────────────

  /** A supplied button as a page toolbar/button entry (Java's FormMapper.mapToButtonDto): the
   *  style a well-known id implies (save/create primary, cancel/back tertiary, delete error). */
  formButton(b: Component): Json {
    const dto = this.mapComponent(b);
    const md = this.buttonMetadata({ ...((dto["metadata"] as Json) ?? {}) }, false);
    const out: Json = { ...md };
    const id = (out["actionId"] as string) ?? "";
    if (!out["buttonStyle"] && (id === "save" || id === "create")) out["buttonStyle"] = "primary";
    else if (!out["buttonStyle"] && (id.startsWith("cancel") || id === "back" || id === "backToList")) out["buttonStyle"] = "tertiary";
    if (!out["color"] && (id === "delete" || id === "delete-edit" || id.startsWith("delete-"))) out["color"] = "error";
    return out;
  }

  mapButton(m: MethodInfo): Json {
    const marker = m.markers["button"];
    const label = typeof marker === "string" ? marker : (((marker as Json | undefined)?.["label"] as string | undefined) ?? (m.markers["label"] as string) ?? humanize(m.name));
    const actionId = camelCase(m.name);
    return {
      type: "Button",
      label: this.T(label),
      actionId,
      buttonStyle: impliedButtonStyle(actionId),
      shortcut: (m.markers["shortcut"] as string) ?? (m.markers["action"] as Json | undefined)?.["shortcut"],
      disabled: !this.authorized(m.markers["disabledUnless"] as AccessGate) || undefined,
      ...lookMembers(lookOf(m.markers), m.owner),
    };
  }

  mapToolbarButton(m: MethodInfo): Json {
    const look = (m.markers["toolbar"] ?? {}) as Json;
    const label = (look["label"] as string) ?? (m.markers["label"] as string) ?? humanize(m.name);
    const style = look["buttonStyle"] as string | undefined;
    return {
      type: "Button",
      label: this.T(label),
      actionId: camelCase(m.name),
      buttonStyle: style && style !== "none" ? style : undefined,
      color: look["color"] && look["color"] !== "none" ? look["color"] : undefined,
      size: look["size"] && look["size"] !== "none" ? look["size"] : undefined,
      separatorBefore: look["separatorBefore"] || undefined,
      shortcut: (m.markers["shortcut"] as string) ?? (m.markers["action"] as Json | undefined)?.["shortcut"],
      disabled: !this.authorized(m.markers["disabledUnless"] as AccessGate) || undefined,
      ...lookMembers(lookOf(m.markers), m.owner),
    };
  }

  // ── Fluent components ─────────────────────────────────────────────────────────────────────

  /** Set by the sync handler: an embedded view's own ServerSide component. */
  embed?: (view: object, hostRoute: string) => ComponentDto;
  /** The route of the view being mapped (an island with no route of its own answers on it). */
  hostRoute = "_empty";

  mapComponent(c: Component | ComponentDto): ComponentDto {
    // a text written where a component goes (a Card's title) is that Text
    if (typeof c === "string") return this.mapComponent(new Text({ text: c }));
    const anyC = c as unknown as Json;
    if ((c as Component).wireType === "EmbeddedView" && this.embed) return this.embed((c as unknown as { view: object }).view, this.hostRoute);
    if (anyC["type"] === "ClientSide" || anyC["type"] === "ServerSide") return c as ComponentDto;
    const wireType = (c as Component).wireType;
    if (wireType === "ContentSlot") return contentSlotComponent(c as Json as Parameters<typeof contentSlotComponent>[0], (s) => this.T(s));
    const props: Json = {};
    let children: ComponentDto[] = [];
    const childKeys = CHILD_KEYS[wireType] ?? [];
    for (const [k, v] of Object.entries(anyC)) {
      if (["id", "style", "cssClasses", "slot", "wireType", "sizing"].includes(k)) continue;
      if (k === "children" && wireType !== "Button") {
        children = [...children, ...((v as Component[]) ?? []).map((x) => this.mapComponent(x))];
        continue;
      }
      if (childKeys.includes(k)) {
        if (v !== undefined && v !== null) children = [...children, ...(Array.isArray(v) ? v : [v]).map((x) => this.mapComponent(x as Component))];
        continue;
      }
      props[k] = typeof v === "string" && COMPONENT_SLOTS[wireType]?.includes(k) ? this.mapComponent(v as unknown as Component) : this.mapProp(v, k);
    }
    if ((wireType === "Dialog" || wireType === "Drawer") && "bind" in props) this.bindOverlay(props);
    const special = this.specialMetadata(wireType, c as Component, props, children);
    return client(special.metadata, {
      id: (anyC["id"] as string) ?? undefined,
      children: special.children,
      style: anyC["style"] as string,
      cssClasses: anyC["cssClasses"] as string,
      slot: anyC["slot"] as string,
      sizing: special.sizing ?? (anyC["sizing"] as string),
    });
  }

  /**
   * A dialog / drawer BOUND to the host's state (`bind: "roomRates"`, Java's BoundOverlays): its
   * `boundStatePath` is the bind relative to the level whose action opened it (a nested form's
   * action carries its path, `prices-`), dots read as dashes; its footer gets Cancel
   * (`bound-cancel`) and the primary Apply (`bound-apply`) after what the developer put there.
   * Both are handled by the renderer, never sent.
   */
  private bindOverlay(props: Json): void {
    const bind = props["bind"];
    delete props["bind"];
    if (typeof bind !== "string" || !bind.trim()) return;
    props["boundStatePath"] = boundStatePath(bind, currentRequest().nestedFormPath ?? "");
    const declared = props["footer"] as ComponentDto | undefined;
    const content: (Component | ComponentDto)[] = [];
    if (declared) content.push(declared);
    content.push(new Button({ label: this.T("Cancel"), actionId: BOUND_CANCEL }));
    content.push(new Button({ label: this.T("Apply"), actionId: BOUND_APPLY, buttonStyle: "primary" }));
    props["footer"] = this.mapComponent(new HorizontalLayout({ content: content as Component[], spacing: true, style: "width: 100%; justify-content: flex-end;" }));
  }

  /** `key`: the property it is the value of. A REST source goes as the client may see it. */
  private mapProp(v: unknown, key = "", inAction = false): unknown {
    if ((key.endsWith("Source") || (inAction && key === "source")) && v && typeof v === "object" && !Array.isArray(v) && !isComponent(v)) return sourceForClient(v as RestDataSource);
    if (v instanceof Component || isComponent(v)) return this.mapComponent(v as Component);
    if (Array.isArray(v)) return v.map((x) => this.mapProp(x));
    if (v instanceof Date) return toWire(undefined, v);
    if (v && typeof v === "object" && Object.getPrototypeOf(v) !== Object.prototype && !Array.isArray(v)) {
      // an object of the application in a component, a row of a grid for one: without what the caller may not read
      const theirs = readable(this, undefined, v, (same) => same);
      if (theirs !== v) return theirs;
      const out: Json = {};
      for (const [k, x] of Object.entries(v)) out[k] = this.mapProp(x, k, key === "restAction");
      return out;
    }
    if (v && typeof v === "object") {
      const out: Json = {};
      for (const [k, x] of Object.entries(v)) out[k] = this.mapProp(x, k, key === "restAction");
      return out;
    }
    return v;
  }

  /** The few components whose wire shape is not their members one to one. */
  private specialMetadata(wireType: string, _c: Component, props: Json, children: ComponentDto[]): { metadata: ReturnType<typeof meta>; children: ComponentDto[]; sizing?: string } {
    switch (wireType) {
      case "Button":
        return { metadata: this.buttonMetadata(props, true), children };
      case "Form": {
        for (const key of ["toolbar", "buttons"]) {
          const list = props[key] as ComponentDto[] | undefined;
          if (list) props[key] = list.map((b) => this.buttonMetadata(withFormButtonStyle({ ...((b["metadata"] as Json) ?? {}) }), false));
        }
        return { metadata: meta("Form", props), children };
      }
      case "Crud": {
        const columns = ((props["columns"] as Json[]) ?? []).map((col) =>
          client(
            meta("GridColumn", {
              ...col,
              label: typeof col["label"] === "string" ? this.T(col["label"] as string) : col["label"],
              dataType: col["dataType"] ?? "string",
              stereotype: col["stereotype"] ?? "regular",
              autoWidth: !col["width"],
              // the alignment the data type implies (Java's GridColumnMapper.getAlignment)
              align: col["align"] ?? impliedAlign(col),
              // icons by value / tone rules: blank tone/label/rules dropped, none = absent (3.0.23)
              icons: fluentIcons(col["icons"]),
              toneWhen: fluentToneRules(col["toneWhen"]),
            }),
            { id: col["id"] as string },
          ),
        );
        const buttons = (key: string) => ((props[key] as ComponentDto[]) ?? []).map((b) => this.buttonMetadata({ ...((b["metadata"] as Json) ?? {}) }, false));
        const md: Json = {
          ...props,
          title: typeof props["title"] === "string" ? this.T(props["title"] as string) : undefined,
          columns,
          searchable: props["searchable"] === true,
          pageSize: (props["pageSize"] as number) > 0 ? props["pageSize"] : 10,
          gridLayout: defaultGridLayout(props["gridLayout"] as string | undefined, props["gridLayouts"] as unknown[] | undefined),
          gridLayouts: offeredGridLayouts(props["gridLayout"] as string | undefined, props["gridLayouts"] as unknown[] | undefined),
          crudlType: props["listingType"] ?? "table",
          filtersLayout: props["filtersLayout"] ?? "auto",
          toolbar: buttons("toolbar"),
          groupActions: buttons("groupActions"),
          searchOnEnter: props["searchOnEnter"] ?? true,
          autoFocusOnSearchText: props["autoFocusOnSearchText"] ?? true,
        };
        delete md["listingType"];
        // row tone rules, span grouping, summary position (Java's CrudlMapper, 3.0.23)
        md["rowToneWhen"] = fluentToneRules(props["rowToneWhen"]);
        const span = String(props["groupDisplay"] ?? "").trim().toLowerCase() === "span";
        md["groupDisplay"] = span ? "span" : undefined;
        const declaredColumns = Array.isArray(props["groupColumns"]) ? (props["groupColumns"] as unknown[]).map(String) : [];
        md["groupColumns"] = span ? (declaredColumns.length ? declaredColumns : props["groupBy"] ? [String(props["groupBy"])] : []) : undefined;
        md["summaryPosition"] = String(props["summaryPosition"] ?? "").trim().toLowerCase() === "bottom" ? "bottom" : undefined;
        return { metadata: meta("Crud", stripUndefined(md)), children, sizing: "fill" };
      }
      case "FoldoutLayout": {
        // the overview and each panel's content (and folded summary) travel as slotted children;
        // the panels' headers in metadata (Java's FoldoutLayoutMapper)
        const kids: ComponentDto[] = [];
        const overview = props["overview"] as ComponentDto | undefined;
        if (overview) kids.push({ ...overview, slot: "overview" });
        const panels = ((props["panels"] as Json[]) ?? []).map((p, i) => {
          if (p["content"]) kids.push({ ...(p["content"] as ComponentDto), slot: `panel-${i}` });
          if (p["summary"]) kids.push({ ...(p["summary"] as ComponentDto), slot: `summary-${i}` });
          return stripUndefined({ title: p["title"], subtitle: p["subtitle"], icon: p["icon"], open: p["open"] !== false, width: p["width"], autoOpen: p["autoOpen"] ? true : undefined });
        });
        const badges = props["badges"] as unknown[] | undefined;
        return {
          metadata: meta("FoldoutLayout", {
            panels,
            headerTitle: props["headerTitle"],
            badges: badges?.length ? badges : undefined,
            orientation: props["orientation"] ?? "vertical",
            navigation: props["navigation"],
            overviewEditActionId: props["overviewEditActionId"],
          }),
          children: [...kids, ...children],
        };
      }
      case "Calendar": {
        const isoDate = (v: unknown) => (v === undefined || v === null ? undefined : String(v).slice(0, 10));
        return {
          metadata: meta("Calendar", {
            ...props,
            month: isoDate(props["month"]),
            events: ((props["events"] as Json[]) ?? []).map((e) => stripUndefined({ ...e, date: isoDate(e["date"]), endDate: isoDate(e["endDate"]) })),
            days: props["days"] ? (props["days"] as Json[]).map((d) => stripUndefined({ ...d, date: isoDate(d["date"]) })) : undefined,
          }),
          children,
        };
      }
      case "Gantt": {
        const isoDate = (v: unknown) => (v === undefined || v === null ? undefined : String(v).slice(0, 10));
        return { metadata: meta("Gantt", { ...props, tasks: ((props["tasks"] as Json[]) ?? []).map((t) => stripUndefined({ ...t, start: isoDate(t["start"]), end: isoDate(t["end"]) })) }), children };
      }
      case "TaskQueue":
        return { metadata: meta("TaskQueue", props), children };
      case "Code":
        return { metadata: meta("Code", codeMembers(props)), children };
      case "MessageList":
        return { metadata: meta("MessageList", messageListMembers(props)), children };
      case "PlanningBoard":
        return { metadata: meta("PlanningBoard", planningBoardMembers(props)), children };
      case "MessageInput":
        return { metadata: meta("MessageInput", messageInputMembers(props)), children };
      case "Badge":
        // an unset colour is "normal", as Java's Badge.color() answers (and as the header badges
        // already send — the page-suppliers corpus case)
        return { metadata: meta("Badge", { ...props, color: props["color"] || "normal" }), children };
      case "ConfirmDialog":
        // a neutral "OK" when no confirmText is declared (Java's ConfirmDialogMapper)
        return { metadata: meta("ConfirmDialog", { openedCondition: "true", ...props, confirmText: props["confirmText"] || "OK" }), children };
      case "Text":
        return { metadata: meta("Text", { ...props, text: typeof props["text"] === "string" ? this.T(props["text"]) : props["text"], container: props["container"] ?? "div" }), children };
      case "Scoreboard": {
        const cards = (props["cards"] ?? props["metrics"] ?? []) as ComponentDto[];
        delete props["cards"];
        delete props["metrics"];
        return { metadata: meta("Scoreboard", props), children: [...cards, ...children] };
      }
      case "DashboardPanel": {
        const content = props["content"] as ComponentDto | undefined;
        delete props["content"];
        return { metadata: meta("DashboardPanel", props), children: content ? [content, ...children] : children };
      }
      case "ResponsiveGrid": {
        const content = (props["content"] ?? []) as ComponentDto[];
        const columns = props["columns"] as string[] | undefined;
        delete props["content"];
        delete props["columns"];
        return { metadata: meta("ResponsiveGrid", { ...props, gridTemplateColumns: columns?.length ? columns.join(" ") : undefined }), children: [...content, ...children] };
      }
      case "DropZone":
        return { metadata: meta("DropZone", { ...props, parameters: props["parameters"] ?? {} }), children };
      case "Notice": {
        const content = (props["content"] ?? []) as ComponentDto[];
        delete props["content"];
        return { metadata: meta("Notice", props), children: [...content, ...children] };
      }
      case "ContextMenu":
      case "Directory":
        return { metadata: meta(wireType, { ...props, menu: menuEntries(props["menu"]) }), children };
      case "MenuBar":
        return { metadata: meta(wireType, { ...props, options: menuEntries(props["options"]) }), children };
      case "GridColumn": {
        const numeric = props["dataType"] === "integer" || props["dataType"] === "number";
        return {
          metadata: meta("GridColumn", { align: numeric ? "end" : undefined, ...props, dataType: props["dataType"] ?? "string", stereotype: props["stereotype"] ?? "regular", autoWidth: !props["width"] }),
          children,
        };
      }
      case "MatrixGrid":
        return { metadata: meta("MatrixGrid", matrixGridMetadata(props)), children };
      case "ActionPanel":
        return { metadata: actionPanelMetadata(props), children };
      case "MicroFrontend": {
        // resolved by the host while it builds the response (core/microfrontends.ts), or as before
        const server = props["resolve"] === "SERVER";
        const timeoutMs = props["timeoutMs"] as number | undefined;
        delete props["resolve"];
        delete props["timeoutMs"];
        const md = meta("MicroFrontend", { ...props, style: (_c as Component).style, cssClasses: (_c as Component).cssClasses });
        if (server) withServerResolution(md, { timeoutMs: typeof timeoutMs === "number" && timeoutMs > 0 ? timeoutMs : undefined, degradeToClient: true });
        return { metadata: md, children };
      }
      case "VirtualList": {
        const page = props["page"] as Json | undefined;
        if (page) props["page"] = { ...page, content: ((page["content"] as ComponentDto[]) ?? []).map((c) => ({ metadata: c["metadata"] })) };
        return { metadata: meta(wireType, props), children };
      }
      default:
        return { metadata: meta(wireType, props), children };
    }
  }

  /** A fluent button's metadata; its group members nest as button metadata too. */
  private buttonMetadata(props: Json, inContent: boolean): Json {
    const out: Json = { ...props };
    delete out["type"];
    const kids = out["children"] as ComponentDto[] | undefined;
    if (kids) out["children"] = kids.map((k) => this.buttonMetadata({ ...((k["metadata"] as Json) ?? k) }, inContent));
    if (typeof out["label"] === "string") out["label"] = this.T(out["label"] as string);
    if (!inContent && out["color"] === "normal") delete out["color"];
    return meta("Button", inContent && out["actionId"] ? { color: "normal", ...out } : out);
  }

  newId(): string {
    return newId();
  }

  meta = metaOf;
}

function triggerWire(t: Json): Json {
  const actionId = camelCase(String(t["action"]));
  const called = t["calledAction"] ? camelCase(String(t["calledAction"])) : undefined;
  switch (t["type"]) {
    case "OnSuccess":
      return { type: "OnSuccess", actionId, calledActionId: called, condition: t["condition"], timeoutMillis: t["timeoutMillis"], background: t["background"] };
    case "OnError":
      return { type: "OnError", actionId, calledActionId: called, condition: t["condition"] };
    case "OnValueChange":
      return { type: "OnValueChange", actionId, propertyName: t["propertyName"], condition: t["condition"] };
    case "OnCustomEvent":
      return { type: "OnCustomEvent", eventName: t["eventName"], actionId, source: "SELF", condition: t["condition"] || undefined };
    default:
      return { type: "OnLoad", actionId, timeoutMillis: t["timeoutMillis"], times: t["times"] ?? 1, condition: t["condition"], background: t["background"] };
  }
}

/** The action ids a view's own triggers name (each trigger's action, then the one it follows). */
export function triggeredActionIds(cls: Function): string[] {
  const ids: string[] = [];
  for (const t of classMarker<Json[]>(cls, "triggers") ?? []) {
    ids.push(camelCase(String(t["action"])));
    if ((t["type"] === "OnSuccess" || t["type"] === "OnError") && t["calledAction"]) ids.push(camelCase(String(t["calledAction"])));
  }
  for (const s of classMarker<Json[]>(cls, "subscribeTo") ?? []) if (s["action"]) ids.push(camelCase(String(s["action"])));
  const autoSave = classMarker<{ action: string }>(cls, "autoSave");
  if (autoSave?.action) ids.push(camelCase(autoSave.action));
  return [...new Set(ids)].filter(Boolean);
}

// ── helpers ─────────────────────────────────────────────────────────────────────────────────

/** The fluent members that travel as the component's CHILDREN rather than as metadata. */
/** A column's alignment when it declares none: numbers and money at the end, booleans centred. */
function impliedAlign(col: Json): string | undefined {
  const dataType = (col["dataType"] as string) ?? "string";
  if (["integer", "number", "money"].includes(dataType) || col["stereotype"] === "money") return "end";
  return dataType === "bool" ? "center" : undefined;
}

/** ContextMenu / Directory / MenuBar entries: a route entry also names its `route`. */
function menuEntries(entries: unknown): Json[] | undefined {
  if (!Array.isArray(entries)) return undefined;
  return (entries as Json[]).map((e) => {
    const submenus = menuEntries(e["submenu"]);
    return { label: e["label"], path: e["path"], route: submenus ? undefined : e["path"], submenus, visible: true };
  });
}

/** A fluent form's toolbar/buttons: save/create are primary, cancel…/back/backToList tertiary (Java FormMapper.resolveStyle). */
function withFormButtonStyle(b: Json): Json {
  if (b["buttonStyle"] !== undefined && b["buttonStyle"] !== null) return b;
  const id = b["actionId"];
  if (typeof id !== "string") return b;
  if (id === "save" || id === "create") return { ...b, buttonStyle: "primary" };
  if (id.startsWith("cancel") || id === "back" || id === "backToList") return { ...b, buttonStyle: "tertiary" };
  return b;
}

// ── MatrixGrid: the Java MatrixGridMapper's rules (defaults travel as absent; one cell per column) ──

const blankToNull = (v: unknown): string | undefined => (typeof v === "string" && v.trim() !== "" ? v : undefined);
const isObj = (v: unknown): v is Json => !!v && typeof v === "object" && !Array.isArray(v);

function matrixEditor(e: unknown): Json | undefined {
  if (!isObj(e)) return undefined;
  return { type: blankToNull(e["type"]) ?? "text", min: e["min"] ?? undefined, max: e["max"] ?? undefined, step: e["step"] ?? undefined };
}

function matrixColumns(cols: unknown): Json[] {
  return (Array.isArray(cols) ? cols : []).filter(isObj).map((c) => ({
    id: c["id"],
    label: c["label"],
    group: c["group"],
    tone: c["tone"],
    past: c["past"] === true,
    editor: matrixEditor(c["editor"]),
  }));
}

/** The layers with an id, in declaration order (a repeated id keeps its first declaration). */
function matrixLayers(raw: unknown): Json[] {
  const seen = new Set<string>();
  const out: Json[] = [];
  for (const l of Array.isArray(raw) ? raw : []) {
    if (!isObj(l)) continue;
    const id = blankToNull(l["id"]);
    if (id === undefined || seen.has(String(id))) continue;
    seen.add(String(id));
    out.push({ id, label: blankToNull(l["label"]) ?? id, editable: l["editable"] === true, hidden: l["hidden"] === true, editor: matrixEditor(l["editor"]) });
  }
  return out;
}

/** A cell's values in the layers the grid DECLARES: a page leaves one out for who may not see it. */
function matrixValues(raw: unknown, layerIds: readonly string[]): Record<string, string> | undefined {
  if (!isObj(raw)) return undefined;
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw)) if (v !== null && v !== undefined && layerIds.includes(k)) out[k] = String(v);
  return Object.keys(out).length ? out : undefined;
}

function matrixRow(row: Json, columnCount: number, layerIds: readonly string[]): Json {
  const given = Array.isArray(row["cells"]) ? (row["cells"] as unknown[]) : [];
  const cells: Json[] = [];
  for (let i = 0; i < columnCount; i++) {
    const cell = i < given.length ? given[i] : null;
    const values = isObj(cell) ? matrixValues(cell["values"], layerIds) : undefined;
    let value = isObj(cell) && cell["value"] !== null && cell["value"] !== undefined ? String(cell["value"]) : "";
    // in a layered grid a blank value travels as the first layer's (for clients that know no layers)
    if (value === "") value = values?.[layerIds[0]!] ?? "";
    cells.push(
      isObj(cell)
        ? {
            value,
            tone: cell["tone"],
            link: cell["link"] === true,
            mark: blankToNull(cell["mark"]),
            icon: blankToNull(cell["icon"]),
            tooltip: blankToNull(cell["tooltip"]),
            disabled: cell["disabled"] === true,
            past: cell["past"] === true,
            values,
          }
        : { value: "", link: false },
    );
  }
  const attributes: Record<string, string> = {};
  if (isObj(row["attributes"])) for (const [k, v] of Object.entries(row["attributes"])) if (v !== null && v !== undefined) attributes[k] = String(v);
  return {
    id: row["id"],
    label: row["label"],
    cells,
    editable: row["editable"] === true,
    emphasis: row["emphasis"] === true,
    children: (Array.isArray(row["children"]) ? row["children"] : []).filter(isObj).map((c) => matrixRow(c, columnCount, layerIds)),
    collapsed: row["collapsed"] === true,
    editor: matrixEditor(row["editor"]),
    attributes,
  };
}

function matrixGridMetadata(props: Json): Json {
  const columns = matrixColumns(props["columns"]);
  const layers = matrixLayers(props["layers"]);
  const layerIds = layers.map((l) => String(l["id"]));
  const sections = (Array.isArray(props["sections"]) ? props["sections"] : []).map((s, i) => {
    const section = isObj(s) ? s : {};
    return {
      id: blankToNull(section["id"]) ?? "section" + i,
      title: section["title"],
      collapsed: section["collapsed"] === true,
      rows: (Array.isArray(section["rows"]) ? section["rows"] : []).filter(isObj).map((r) => matrixRow(r, columns.length, layerIds)),
      header: blankToNull(section["header"]),
    };
  });
  const list = (v: unknown) => (Array.isArray(v) ? v.filter(isObj) : []);
  return {
    rowHeaderLabel: props["rowHeaderLabel"],
    columns,
    sections,
    cellActionId: props["cellActionId"],
    editActionId: props["editActionId"],
    // the defaults travel as absent: "absent == default" (none / immediate)
    selection: props["selection"] && props["selection"] !== "none" ? props["selection"] : undefined,
    selectionActions: list(props["selectionActions"]).map((a) => ({
      actionId: a["actionId"],
      label: a["label"],
      icon: a["icon"],
      parameters: a["parameters"] && Object.keys(a["parameters"]).length ? a["parameters"] : undefined,
      group: blankToNull(a["group"]),
      confirmation: selectionConfirmationOf(a["confirmation"]),
    })),
    selectionActionId: blankToNull(props["selectionActionId"]),
    editMode: props["editMode"] && props["editMode"] !== "immediate" ? props["editMode"] : undefined,
    toneRules: list(props["toneRules"])
      .filter((r) => blankToNull(r["when"]) !== undefined)
      .map((r) => ({ when: r["when"], tone: r["tone"] })),
    legend: list(props["legend"]).map((l) => ({ label: l["label"], tone: l["tone"], kind: l["kind"] ?? "fill" })),
    rowFilter: props["rowFilter"] === true,
    attributeColumns: matrixColumns(props["attributeColumns"]),
    addColumnActionId: blankToNull(props["addColumnActionId"]),
    addColumnLabel: blankToNull(props["addColumnLabel"]),
    layers: layers.length ? layers : undefined,
    windowActionId: blankToNull(props["windowActionId"]),
    windowStart: blankToNull(props["windowStart"]),
    windowLabel: blankToNull(props["windowLabel"]),
  };
}

/** The properties that hold a component, where a plain string stands for a Text. */
const COMPONENT_SLOTS: Record<string, string[]> = {
  Card: ["content", "title", "subtitle", "media", "headerPrefix", "header", "headerSuffix", "footer"],
  Dialog: ["header", "content", "footer"],
  Drawer: ["header", "content", "footer"],
  ConfirmDialog: ["content"],
};

const CHILD_KEYS: Record<string, string[]> = {
  Form: ["content"],
  DropZone: ["content"],
  VerticalLayout: ["content"],
  HorizontalLayout: ["content"],
  Div: ["content"],
  SplitLayout: ["master", "detail"],
  MasterDetailLayout: ["master", "detail"],
  ConfirmDialog: ["content"],
  Container: ["content"],
  FullWidth: ["content"],
  Scroller: ["content"],
  FormItem: ["content"],
  FormSubSection: ["content"],
  CarouselLayout: ["content"],
  BoardLayout: ["rows"],
  BoardLayoutRow: ["content"],
  BoardLayoutItem: ["content"],
};

export interface TabGroup {
  name: string;
  open: boolean;
  key?: string;
  show?: string;
  shortcut?: string;
  fields: FieldInfo[];
}

export function tabGroups(fields: FieldInfo[]): TabGroup[] {
  const groups: TabGroup[] = [];
  let current = "Tab";
  for (const f of fields) {
    const tb = f.marker<{ name: string; open?: boolean; key?: string; show?: string; shortcut?: string }>("tab");
    if (tb) current = tb.name;
    if (!groups.length || groups[groups.length - 1]!.name !== current) {
      groups.push({ name: current, open: tb?.open ?? false, key: tb?.key, show: tb?.show, shortcut: tb?.shortcut ?? "", fields: [] });
    }
    groups[groups.length - 1]!.fields.push(f);
  }
  return groups;
}

/** The section a field of `cls` falls in (the last one declared at or before it). */
function sectionOf(cls: Function, target: FieldInfo): SectionMarker | null {
  let current: SectionMarker | null = null;
  for (const f of viewFields(cls)) {
    const m = f.marker<SectionMarker>("section");
    if (m) current = m;
    if (f.name === target.name) return current;
  }
  return current;
}

function sameSection(a: SectionMarker, b: SectionMarker): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

function sectionColumns(section: SectionMarker | null, formColumns: number): number {
  return section && section.columns >= 1 ? section.columns : formColumns;
}

function withSectionExtras(card: ComponentDto, section: SectionMarker | null): ComponentDto {
  if (!section?.sticky) return card;
  const c = card as Json;
  c["cssClasses"] = (((c["cssClasses"] as string) ?? "mateu-section") + " mateu-section--sticky").trim();
  c["style"] = ((c["style"] as string) ?? "") + STICKY_SECTION_STYLE;
  return card;
}

function footerRow(buttons: ComponentDto[]): ComponentDto {
  return client(meta("HorizontalLayout", { spacing: false }), { children: buttons, style: "justify-content: flex-end; width: 100%;" });
}

/** The style a `@button` declaring none takes from its id (Java's FormMapper.resolveStyle):
 *  save / create are primary, a leave action (cancel…, back, backToList) tertiary. */
function impliedButtonStyle(actionId: string): string | undefined {
  if (actionId === "save" || actionId === "create") return "primary";
  if (actionId.startsWith("cancel") || actionId === "back" || actionId === "backToList") return "tertiary";
  return undefined;
}

/** The grid a `@button({ forGrid })` method acts on; undefined for a page button. */
export function forGridOf(m: MethodInfo): string | undefined {
  const marker = m.markers["button"];
  const grid = marker && typeof marker === "object" ? ((marker as Json)["forGrid"] as string | undefined) : undefined;
  return grid && grid.trim() ? grid.trim() : undefined;
}

/** The look object a method's `kind` marker carries (`@button(label, {…})`, `@toolbar({…})`). */
function markerLook(m: MethodInfo, kind: string): Json {
  const marker = m.markers[kind];
  return marker && typeof marker === "object" ? (marker as Json) : {};
}

/** Methods sorted by their `@button` / `@toolbar` `order` (stable: declaration order on ties). */
export function sortedByButtonOrder(methods: MethodInfo[], kind = "button"): MethodInfo[] {
  return [...methods].sort((a, b) => ((markerLook(a, kind)["order"] as number) ?? 0) - ((markerLook(b, kind)["order"] as number) ?? 0));
}

/** Buttons grouped like Java's PageButtonsBuilder: members sharing a `group` collapse into one
 *  menu button (a SPLIT button when one of them is `groupPrimary`). */
export function groupedButtons(methods: MethodInfo[], buttons: Json[], kind = "toolbar"): Json[] {
  const order: string[] = [];
  const groups = new Map<string, [Json, Json][]>();
  methods.forEach((m, i) => {
    const look = markerLook(m, kind);
    const group = look["group"] as string | undefined;
    const key = group && group.trim() ? group : "__solo__" + m.name;
    if (!groups.has(key)) {
      groups.set(key, []);
      order.push(key);
    }
    groups.get(key)!.push([look, buttons[i]!]);
  });
  const out: Json[] = [];
  for (const key of order) {
    const members = groups.get(key)!;
    const [firstLook, first] = members[0]!;
    const group = firstLook["group"] as string | undefined;
    if (!(group && group.trim())) {
      out.push(first);
      continue;
    }
    const primary = members.find(([look]) => look["groupPrimary"])?.[1];
    const rest = members.filter(([, b]) => b !== primary).map(([, b]) => ({ ...b, separatorBefore: undefined }));
    const separator = firstLook["separatorBefore"] ? true : undefined;
    if (primary) out.push({ ...primary, children: rest, split: true, separatorBefore: separator });
    else out.push({ type: "Button", label: humanizeConstantGroup(group), actionId: "", children: rest, separatorBefore: separator });
  }
  return out;
}

function humanizeConstantGroup(s: string): string {
  return s.length > 1 ? s[0]!.toUpperCase() + s.slice(1).replace(/_/g, " ").toLowerCase() : s;
}

/** A dense header's columns when `@section({ columns })` leaves them unset (Java's DENSE_COLUMNS). */
export const DENSE_COLUMNS = 4;

/** A dense section's data field as a read-only property CELL (grid / component fields untouched). */
function asPropertyCell(field: ComponentDto): ComponentDto {
  const m = (field as Json)["metadata"] as Json;
  if (m?.["type"] !== "FormField" || m["stereotype"] === "grid" || m["dataType"] === "component") return field;
  m["propertyCell"] = true;
  m["readOnly"] = true;
  return field;
}

interface FoldoutDetailMarker {
  overview: string[];
  folded: string[];
  orientation: string;
}

/** A @foldoutDetail panel's widths (Java's FoldoutDetailRenderer NARROW / MEDIUM / WIDE). */
const PANEL_WIDTHS: Record<string, string> = { NARROW: "20rem", MEDIUM: "28rem", WIDE: "44rem" };

/** A foldout panel's width: the section's `panelWidth` when it fixes one; otherwise wide for a
 *  list, a mapping or a component, narrow for up to four fields, medium for more. */
function panelWidthOf(section: SectionMarker | null, fields: FieldInfo[]): string {
  const declared = section?.panelWidth ?? "AUTO";
  if (PANEL_WIDTHS[declared]) return PANEL_WIDTHS[declared]!;
  if (fields.some((f) => ["list", "map", "component"].includes(f.type.kind))) return PANEL_WIDTHS["WIDE"]!;
  return fields.length <= 4 ? PANEL_WIDTHS["NARROW"]! : PANEL_WIDTHS["MEDIUM"]!;
}

/** Whether a field has nothing to show in a foldout: null, a blank string, an empty list or map. */
function foldoutEmpty(f: FieldInfo, instance: object): boolean {
  const value = (instance as Record<string, unknown>)[f.name];
  if (value === null || value === undefined) return true;
  if (typeof value === "string") return !value.trim();
  if (Array.isArray(value)) return value.length === 0;
  if (value instanceof Map || value instanceof Set) return value.size === 0;
  if (typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype) return Object.keys(value).length === 0;
  return false;
}

function slotted(component: ComponentDto, slot: string): ComponentDto {
  (component as Json)["slot"] = slot;
  return component;
}

function singleOrStack(children: ComponentDto[]): ComponentDto {
  return children.length === 1 ? children[0]! : client(meta("VerticalLayout"), { children, style: "width: 100%;" });
}

function rightRow(buttons: ComponentDto[]): ComponentDto {
  return client(meta("HorizontalLayout", { spacing: true }), { children: buttons, style: "justify-content: flex-end; width: 100%;" });
}

function asPropertyRow(field: ComponentDto): ComponentDto {
  const m = (field as Json)["metadata"] as Json;
  if (m["type"] !== "FormField" || m["stereotype"] === "grid") return field;
  m["propertyRow"] = true;
  m["readOnly"] = true;
  m["colspan"] = 1;
  return field;
}

/** The gutter between the columns of a zoned row: their property rows run label-left /
 *  value-right, so with a narrow gap one column's value ran into the next one's label (mirrors
 *  Java's SectionFormRenderer.ZONE_GAP). */
export const ZONE_GAP = "2rem";

/**
 * A grid that opens a section or a tab and is named like it (`@Section("Services")` over a services
 * list, a "Passengers" tab holding the passengers) would print the same word twice: the heading and,
 * right under it, the grid's own label. The grid's label is dropped — the hidden-label convention
 * (an empty label): renderers still name the grid from its field id. Only the FIRST field counts,
 * and a tab strip met before any field stops the search (mirrors Java's RepeatedGridLabel).
 */
export function dropRepeatedGridLabel(fields: ComponentDto[], title: string | null | undefined): ComponentDto[] {
  if (!title?.trim()) return fields;
  for (let i = 0; i < fields.length; i++) {
    const m = ((fields[i] as Json)?.["metadata"] ?? {}) as Json;
    if (m["type"] === "TabLayout") return fields;
    if (m["type"] !== "FormField") continue;
    if (m["stereotype"] !== "grid" || (typeof m["label"] === "string" ? m["label"] : "").trim().toLowerCase() !== title.trim().toLowerCase()) return fields;
    const out = [...fields];
    out[i] = { ...(fields[i] as Json), metadata: { ...m, label: "" } } as ComponentDto;
    return out;
  }
  return fields;
}

export function proportionalZoneTracks(tracks: string[]): string[] {
  if (tracks.length && tracks.every((t) => /^\d*\.?\d+%$/.test(t))) return tracks.map((t) => t.slice(0, -1) + "fr");
  return tracks;
}

function rendersInAnyForm(f: FieldInfo): boolean {
  const hidden = f.marker("hidden");
  if (hidden === true) return false;
  if (f.type.kind === "component") return false;
  return !(f.has("kpi") || f.has("headerBadge") || f.has("timestamp") || f.has("aside") || f.has("version") || f.has("pageAvatar") || f.has("pageHeader") || f.has("pageFooter"));
}

export function isTechnicalId(f: FieldInfo): boolean {
  return f.name === "id" && !f.has("editableOnlyWhenCreating") && !f.has("generatedValue");
}

function isComponentClass(cls: Function): boolean {
  return cls === Component || cls.prototype instanceof Component;
}

export { COMPACT_STYLE };


/** A fluent/YAML column's icons by value on the wire: value → {icon, tone?, label?}, blank
 * tone/label left out, none = undefined (Java's GridColumnMapper.mapIcons, 3.0.23). */
function fluentIcons(raw: unknown): Json | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const out: Json = {};
  for (const [value, spec] of Object.entries(raw as Json)) {
    if (!spec || typeof spec !== "object") continue;
    const s = spec as Json;
    const icon = String(s["icon"] ?? "").trim();
    if (!icon) continue;
    const blank = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : undefined);
    out[value] = stripUndefined({ icon, tone: blank(s["tone"]), label: blank(s["label"]) });
  }
  return Object.keys(out).length ? out : undefined;
}

/** Tone rules on the wire: blank expressions/tones dropped, none = undefined (Java's
 * GridColumnMapper.mapToneRules, 3.0.23). */
function fluentToneRules(raw: unknown): Json[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out = raw
    .filter((r) => r && typeof r === "object")
    .map((r) => r as Json)
    .map((r) => ({ expression: String(r["expression"] ?? r["expr"] ?? "").trim(), tone: String(r["tone"] ?? "").trim() }))
    .filter((r) => r.expression && r.tone);
  return out.length ? out : undefined;
}

const STATUS_TONES: Record<string, string> = { SUCCESS: "success", WARNING: "warning", DANGER: "danger", INFO: "info" };

/** The tones of a @status field as the wire says them: for an enum every member in the default
 *  tone, then each mapping's (Java's StatusTones; NONE → neutral). */
function statusTonesOf(f: FieldInfo): Json {
  const status = f.marker<{ mappings: Record<string, string>; default: string }>("status")!;
  const tone = (kind: string | undefined) => STATUS_TONES[String(kind ?? "").toUpperCase()] ?? "neutral";
  const tones: Json = {};
  if (f.type.kind === "enum") for (const m of enumMembers(f.type.enum)) tones[m.name] = tone(status.default);
  for (const [raw, kind] of Object.entries(status.mappings ?? {})) tones[raw] = tone(kind);
  return tones;
}

/** A matrix selection action's question on the wire (absent: it runs at once). */
function selectionConfirmationOf(raw: unknown): Record<string, unknown> | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const c = raw as Record<string, unknown>;
  return { title: c["title"], message: c["message"], confirmationText: c["confirmationText"], denialText: c["denialText"] };
}

/** ActionPanel's defaults, as Java's ActionPanelMapper: a count implies populated, 10 per column;
 *  the overlay's label gets its default, an inline link cloud's is an optional heading,
 *  ignores the shortcut and has 3 columns unless told otherwise. */
function actionPanelMetadata(props: Json): ReturnType<typeof meta> {
  const inline = props["inline"] === true;
  const label = typeof props["label"] === "string" && props["label"].trim() ? props["label"] : undefined;
  const max = typeof props["maxPerCategory"] === "number" && props["maxPerCategory"] > 0 ? props["maxPerCategory"] : 10;
  const columns = typeof props["columns"] === "number" && props["columns"] > 0 ? props["columns"] : 3;
  const categories = ((props["categories"] as Json[] | undefined) ?? []).map((c) => ({
    title: c["title"] ?? null,
    actions: ((c["actions"] as Json[] | undefined) ?? []).map((a) => ({
      label: a["label"] ?? null,
      actionId: a["actionId"] ?? null,
      parameters: a["parameters"] ?? null,
      count: a["count"] ?? null,
      populated: a["populated"] === true || (typeof a["count"] === "number" && a["count"] > 0),
      disabled: a["disabled"] === true,
    })),
  }));
  const md = meta("ActionPanel", {
    ...props,
    categories,
    maxPerCategory: max,
    hideUnpopulatedToggle: props["hideUnpopulatedToggle"] === true,
    shortcut: inline ? undefined : props["shortcut"],
    inline: inline || undefined,
    columns: inline ? columns : undefined,
  });
  if (label) md["label"] = label;
  else if (inline) delete md["label"];
  return md;
}
