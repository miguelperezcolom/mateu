// Validates a YAML definition against the generated `specs-schema.json` and reports EVERY problem
// with where it is — the authoring half of the MCP plane (`mateu_validate_uidl`).
//
// The TypeScript twin of Java's UidlValidator (and Python's authoring/validator.py): the rules are
// NORMATIVE (conformance/mcp/README.md) and conformance/mcp/authoring.json pins identical reports in
// every backend. The text is COMPOSED — `yaml` with the failsafe schema keeps every scalar as its
// raw text, with its style and position — then walked next to the schema:
//
// - scalars are typed by their raw text, never by a YAML resolver: a quoted scalar is a string; a
//   plain one is null (`~`, `null`, empty), a boolean, a number or a string;
// - an unknown key is a WARNING (the loader ignores it), everything that makes the loader fail is an
//   ERROR; semantic findings (undeclared actions, references that do not resolve) are warnings.
//
// Pure: no I/O and no app state beyond the ValidationContext it is handed.
import { isAlias, isMap, isScalar, isSeq, LineCounter, parseDocument, type Document, type Pair, type Scalar, type YAMLMap, type YAMLSeq } from "yaml";
import type { Json } from "../../dtos/build.js";
import { parse as parseExpression } from "../expression.js";
import { clientChosenOrigin } from "../urlTemplate.js";

/** Largest definition accepted (UTF-8 bytes); the same limit in every implementation. */
export const MAX_YAML_BYTES = 262_144;
/** Most nodes walked (an alias-bomb guard: aliases share nodes, the walk would not). */
export const MAX_NODES = 100_000;

const INT = /^[-+]?[0-9]+$/;
const FLOAT = /^[-+]?(\.[0-9]+|[0-9]+(\.[0-9]*)?)([eE][-+]?[0-9]+)?$/;
const IDENTIFIER = /^[A-Za-z_][A-Za-z0-9_]*$/;
const PLACEHOLDER = /\$\{([^}]+)}/g;
const CLIENT_ONLY_ROOT = /(?<![\w$.])(data|appState|appData)\s*(\.|\?\.|\[)/;
const REF_PREFIX = "#/$defs/";

const TYPED_KINDS: Record<string, string> = {
  UI: "mount",
  Routes: "routes",
  Sources: "sources",
  Actions: "actions",
  Translations: "translations",
  Environment: "environment",
  Types: "types",
  Project: "project",
};

export type Predicate = (name: string) => boolean;

/**
 * What the app around a definition knows: which names resolve. Each predicate may be undefined —
 * "unknown here" — and its check is then skipped. An undefined `action` counts as an empty action
 * catalogue.
 */
export interface ValidationContext {
  source?: Predicate;
  partial?: Predicate;
  component?: Predicate;
  action?: Predicate;
  fieldType?: Predicate;
}

/** A context over fixed name sets (tests, the conformance corpus); undefined/null = unknown. */
export function contextOf(names: {
  sources?: string[] | null;
  partials?: string[] | null;
  components?: string[] | null;
  actions?: string[] | null;
  fieldTypes?: string[] | null;
}): ValidationContext {
  const contains = (list?: string[] | null): Predicate | undefined => {
    if (list === undefined || list === null) return undefined;
    const known = new Set(list);
    return (n) => known.has(n);
  };
  return {
    source: contains(names.sources),
    partial: contains(names.partials),
    component: contains(names.components),
    action: contains(names.actions),
    fieldType: contains(names.fieldTypes),
  };
}

export interface Issue {
  code: string;
  message: string;
  path: string;
  line?: number;
  column?: number;
}

export interface ValidationReport {
  valid: boolean;
  kind: string | null;
  errors: Issue[];
  warnings: Issue[];
}

type YNode = Scalar | YAMLMap | YAMLSeq | null;
type Mark = { line: number; col: number } | undefined;

/** The validator over one parsed `specs-schema.json`. */
export class UidlValidator {
  readonly defs: Json;

  constructor(readonly specs: Json) {
    this.defs = (specs["$defs"] as Json) ?? {};
  }

  /** The report `{valid, kind, errors, warnings}` of `text`; never throws. */
  validate(text: string | null | undefined, context: ValidationContext = {}): ValidationReport {
    return new Run(this, context).validate(text);
  }
}

class TooComplex extends Error {}

class Run {
  private readonly specs: Json;
  private readonly defs: Json;
  private readonly errors: Issue[] = [];
  private readonly warnings: Issue[] = [];
  private kind: string | null = null;
  private declaredActions: Set<string> | undefined;
  /** An app shell: its flows run from the menu, with no page. */
  private shell = false;
  private visited = 0;
  private aborted = false;
  private lines = new LineCounter();
  private doc?: Document;

  constructor(
    validator: UidlValidator,
    private readonly context: ValidationContext,
  ) {
    this.specs = validator.specs;
    this.defs = validator.defs;
  }

  validate(text: string | null | undefined): ValidationReport {
    if (text === null || text === undefined || !text.trim()) {
      this.issue(this.errors, "empty", "The YAML is empty.", "$", undefined);
      return this.report();
    }
    if (Buffer.byteLength(text, "utf8") > MAX_YAML_BYTES) {
      this.issue(this.errors, "too_large", `The YAML is larger than the ${MAX_YAML_BYTES}-byte limit.`, "$", undefined);
      return this.report();
    }
    let doc: Document;
    try {
      doc = parseDocument(text, { schema: "failsafe", uniqueKeys: false, lineCounter: this.lines, merge: false });
    } catch (e) {
      this.issue(this.errors, "yaml_syntax", String((e as Error).message ?? e), "$", undefined);
      return this.report();
    }
    if (doc.errors.length) {
      const first = doc.errors[0]!;
      const message = first.message.split("\n")[0]!.replace(/ at line \d+, column \d+:?$/, "").trim();
      const pos = first.linePos?.[0];
      this.issue(this.errors, "yaml_syntax", capitalize(message) + (message.endsWith(".") ? "" : "."), "$", pos ? { line: pos.line, col: pos.col } : undefined);
      return this.report();
    }
    this.doc = doc;
    const root = this.deref(doc.contents as unknown);
    if (root === null || isNull(root)) {
      this.issue(this.errors, "empty", "The YAML is empty.", "$", undefined);
      return this.report();
    }
    try {
      this.validateRoot(root);
    } catch (e) {
      if (e instanceof RangeError || e instanceof TooComplex) this.tooComplex();
      else throw e;
    }
    return this.report();
  }

  private report(): ValidationReport {
    return { valid: this.errors.length === 0, kind: this.kind, errors: this.errors, warnings: this.warnings };
  }

  private deref(node: unknown): YNode {
    if (node === null || node === undefined) return null;
    if (isAlias(node)) return this.deref(this.doc ? node.resolve(this.doc) : null);
    if (isScalar(node) || isMap(node) || isSeq(node)) return node as YNode;
    return null;
  }

  private mark(node: unknown): Mark {
    const range = (node as { range?: [number, number, number] } | null)?.range;
    if (!range) return undefined;
    return this.lines.linePos(range[0]);
  }

  // ── root classification ──────────────────────────────────────────────────────────────────

  private validateRoot(root: Exclude<YNode, null>): void {
    if (isSeq(root)) {
      this.kind = "routes";
      this.validateNode(root, this.branch((b) => b["type"] === "array"), "$", null);
      return;
    }
    if (!isMap(root)) {
      this.unknownKind(root);
      return;
    }
    const typeNode = this.get(root, "type");
    const type = scalarText(typeNode);
    if (type !== null && type in TYPED_KINDS) {
      this.kind = TYPED_KINDS[type]!;
      this.validateObject(root, this.branch((b) => constOf(b) === type), "$", null, {});
      return;
    }
    if (type !== null || typeNode !== undefined) {
      // a component at the root: a page (or an app shell), with the page-level keys beside it
      this.kind = "component";
      const pageBranch = this.branch((b) => "allOf" in b);
      const pageKeys = (((pageBranch["allOf"] as Json[])[1]!["properties"] as Json) ?? {}) as Json;
      this.shell = type === "AppShell";
      this.prepareActionCheck(root, !this.shell);
      this.validateDiscriminated(root, (this.defs["Component"] as Json) ?? {}, "Component", "$", pageKeys);
      return;
    }
    if (this.has(root, "layout") || this.has(root, "layoutDelta")) {
      this.kind = "envelope";
      this.prepareActionCheck(root, true);
      this.validateObject(root, this.branch((b) => "layout" in ((b["properties"] as Json) ?? {})), "$", null, {});
      return;
    }
    let typeless: string | null = null;
    let which: ((b: Json) => boolean) | null = null;
    const sources = this.get(root, "sources");
    if (this.has(root, "content")) {
      typeless = "partial";
      which = (b) => JSON.stringify(b["required"]) === JSON.stringify(["content"]);
    } else if (this.has(root, "components")) {
      typeless = "components";
      which = (b) => "components" in ((b["properties"] as Json) ?? {});
    } else if (this.has(root, "routes")) {
      typeless = "routes";
      which = (b) => constOf(b) === "Routes";
    } else if (this.has(root, "actions")) {
      typeless = "actions";
      which = (b) => constOf(b) === "Actions";
    } else if (this.has(root, "types")) {
      typeless = "types";
      which = (b) => constOf(b) === "Types";
    } else if (this.has(root, "messages")) {
      typeless = "translations";
      which = (b) => constOf(b) === "Translations";
    } else if (sources !== undefined && isSeq(sources)) {
      typeless = "sources";
      which = (b) => constOf(b) === "Sources";
    } else if (sources !== undefined && isMap(sources)) {
      typeless = "environment";
      which = (b) => constOf(b) === "Environment";
    }
    if (typeless === null || which === null) {
      this.unknownKind(root);
      return;
    }
    this.kind = typeless;
    this.validateObject(root, this.branch(which), "$", null, {});
  }

  private unknownKind(root: unknown): void {
    this.issue(
      this.errors,
      "unknown_kind",
      "Cannot tell what kind of definition this is: give it a `type:` (a component such as" +
        " VerticalLayout, or a file kind such as UI, Routes or Sources), or a `layout:`," +
        " `content:` or `components:` key.",
      "$",
      this.mark(root),
    );
  }

  private branch(predicate: (b: Json) => boolean): Json {
    for (const branch of (this.specs["oneOf"] as Json[]) ?? []) if (predicate(branch)) return branch;
    throw new Error("specs-schema.json lacks an expected root branch");
  }

  /** The page's own declared action ids, unless a view model is named (it owns the actions). */
  private prepareActionCheck(root: YAMLMap, applies: boolean): void {
    if (!applies || !blank(scalarText(this.get(root, "viewModel")))) return;
    this.declaredActions = new Set();
    const actions = this.get(root, "actions");
    if (actions !== undefined && isSeq(actions)) {
      for (const raw of actions.items) {
        const item = this.deref(raw);
        if (item && isMap(item)) {
          const id = scalarText(this.get(item, "id"));
          if (id !== null) this.declaredActions.add(id);
        }
      }
    }
  }

  // ── the walk ─────────────────────────────────────────────────────────────────────────────

  private validateNode(node: YNode, schemaIn: Json, path: string, key: string | null): void {
    if (!this.count()) return;
    let schema = schemaIn;
    let defName: string | null = null;
    while ("$ref" in schema) {
      defName = String(schema["$ref"]).slice(REF_PREFIX.length);
      schema = (this.defs[defName] as Json) ?? {};
    }
    if (node === null || isNull(node)) return;
    if ("oneOf" in schema) {
      this.validateDiscriminated(node, schema, defName, path, null);
      return;
    }
    if ("enum" in schema) {
      if (!isScalar(node)) {
        this.wrongType(node, "a string", path);
        return;
      }
      const allowed = (schema["enum"] as unknown[]).map(asText);
      const value = rawText(node);
      if (!allowed.includes(value)) {
        this.issue(this.errors, "invalid_value", `${quote(value)} is not a valid ${key ?? "value"} — use one of: ${allowed.join(", ")}.`, path, this.mark(node));
      }
      return;
    }
    const types = typesOf(schema);
    if (types.length && !fits(node, types)) {
      this.wrongType(node, expected(types), path);
      return;
    }
    if (isMap(node) && ("properties" in schema || "additionalProperties" in schema)) {
      this.validateObject(node, schema, path, defName, {});
    } else if (isSeq(node) && "items" in schema) {
      const items = schema["items"] as Json;
      node.items.forEach((item, i) => this.validateNode(this.deref(item), items, `${path}[${i}]`, key));
    }
  }

  private validateDiscriminated(node: Exclude<YNode, null>, family: Json, familyName: string | null, path: string, extraKeys: Json | null): void {
    if (!isMap(node)) {
      this.wrongType(node, "a mapping", path);
      return;
    }
    const typeNode = this.get(node, "type");
    if (typeNode === undefined || typeNode === null || isNull(typeNode)) {
      this.issue(this.errors, "missing_type", `Missing "type": a ${familyName} must say which one it is.`, path, this.mark(node));
      return;
    }
    if (!isScalar(typeNode)) {
      this.wrongType(typeNode, "a string", path + ".type");
      return;
    }
    const type = rawText(typeNode);
    const candidates: string[] = [];
    let member: string | null = null;
    for (const ref of (family["oneOf"] as Json[]) ?? []) {
      const name = String(ref["$ref"] ?? "").slice(REF_PREFIX.length);
      const c = ((((this.defs[name] as Json) ?? {})["properties"] as Json) ?? {})["type"] as Json | undefined;
      const constValue = c?.["const"];
      const candidate = constValue !== undefined && constValue !== null ? asText(constValue) : name;
      candidates.push(candidate);
      if (candidate === type) member = name;
    }
    if (member === null) {
      const suggestion = suggest(type, candidates);
      this.issue(
        this.errors,
        "unknown_type",
        `Unknown ${familyName} type ${quote(type)}.` + (suggestion !== null ? ` Did you mean ${quote(suggestion)}?` : ""),
        path + ".type",
        this.mark(typeNode),
      );
      return;
    }
    this.validateObject(node, (this.defs[member] as Json) ?? {}, path, member, { ...(extraKeys ?? {}) });
  }

  private validateObject(mapping: YAMLMap, schema: Json, path: string, defName: string | null, extraKeys: Json): void {
    const properties = (schema["properties"] as Json) ?? {};
    for (const required of (schema["required"] as unknown[]) ?? []) {
      if (this.get(mapping, asText(required)) === undefined) {
        this.issue(this.errors, "missing_required", `Missing required key ${quote(asText(required))}.`, path, this.mark(mapping));
      }
    }
    const additional = schema["additionalProperties"];
    for (const pair of mapping.items as Pair<unknown, unknown>[]) {
      if (this.aborted) return;
      const keyNode = this.deref(pair.key);
      if (!keyNode || !isScalar(keyNode)) continue;
      const key = rawText(keyNode);
      const value = this.deref(pair.value);
      const childPath = path + segment(key);
      let propertySchema = Object.prototype.hasOwnProperty.call(properties, key) ? (properties[key] as Json) : undefined;
      if (propertySchema === undefined && Object.prototype.hasOwnProperty.call(extraKeys, key)) propertySchema = extraKeys[key] as Json;
      if (propertySchema !== undefined) {
        this.semantic(defName, key, value, childPath);
        this.validateNode(value, propertySchema, childPath, key);
      } else if (additional && typeof additional === "object" && !Array.isArray(additional)) {
        this.validateNode(value, additional as Json, childPath, key);
      } else if ("properties" in schema) {
        const known = [...Object.keys(properties), ...Object.keys(extraKeys)];
        const suggestion = suggest(key, known);
        this.issue(
          this.warnings,
          "unknown_property",
          `Unknown key ${quote(key)} (ignored).` + (suggestion !== null ? ` Did you mean ${quote(suggestion)}?` : ` Known keys here: ${known.join(", ")}.`),
          childPath,
          this.mark(keyNode),
        );
      }
    }
  }

  // ── semantic checks ──────────────────────────────────────────────────────────────────────

  private semantic(defName: string | null, key: string, value: YNode, path: string): void {
    const text = scalarText(value ?? undefined);
    if (text === null || blank(text)) return;
    const ctx = this.context;
    if (key === "when" && defName !== null && STEP_DEFS.has(defName)) {
      this.condition(text, path, value);
      return;
    }
    if (key === "ref" && defName === "RestDataSource") {
      this.resolves(ctx.source, text, "unresolved_source", `Source ${quote(text)} is not in the source catalogue (sources.yaml).`, path, value);
    } else if (key === "ref" && defName === "Partial") {
      this.resolves(ctx.partial, text, "unresolved_partial", `Partial ${quote(text)} does not exist (specs/ui/partials/).`, path, value);
    } else if (key === "ref" && defName === "ComponentRef") {
      this.resolves(ctx.component, text, "unresolved_component", `Component ${quote(text)} is not in the business component catalogue (components.yaml).`, path, value);
    } else if ((key === "url" || key === "body") && defName === "RestDataSource") {
      this.proxySafe(text, path, value);
      if (key === "url") this.originSafe(text, path, value);
    } else if (key === "fieldType") {
      this.resolves(ctx.fieldType, text, "unresolved_field_type", `Field type ${quote(text)} is not in the field type catalogue (types.yaml).`, path, value);
    } else if (this.declaredActions !== undefined && (key === "actionId" || key.endsWith("ActionId")) && !this.declaredActions.has(text) && !(ctx.action && ctx.action(text))) {
      this.issue(
        this.warnings,
        "undeclared_action",
        `Action ${quote(text)} is not declared in this page's actions: (or the action catalogue);` + " it only runs if the view model bound to the page has an action of that name.",
        path,
        this.mark(value),
      );
    }
  }

  /**
   * A step's `when:` (flows that wait): a call the browser's evaluator does not allow makes the
   * condition unknown, so the step never runs; in an app shell's flow (a menu) there is no page, so
   * `state` and `data` are empty. Both are warnings: the flow still runs. (The Java reference's rule.)
   */
  private condition(expr: string, path: string, at: YNode): void {
    const unsupported = unsupportedConditionCall(expr);
    if (unsupported !== null) {
      this.issue(
        this.warnings,
        "unsupported_condition",
        `Condition ${quote(expr)} uses ${unsupported}: a step's when: may call only ${CONDITION_METHODS.join(", ")}` +
          ` and Math.${CONDITION_MATH.join("/")}. Anything else makes the condition unknown, and the step is skipped.`,
        path,
        this.mark(at),
      );
    }
    if (this.shell && PAGE_READ.test(stripStrings(expr))) {
      this.issue(
        this.warnings,
        "menu_condition_reads_page",
        `Condition ${quote(expr)} reads state or data, but a menu flow has no page: both are empty here. Read` +
          " appState, appData or route instead.",
        path,
        this.mark(at),
      );
    }
  }

  /**
   * A source template the SERVER cannot evaluate the way the browser does: on a proxied source such
   * a placeholder renders empty. `data` / `appState` / `appData` exist only in the browser.
   */
  private proxySafe(template: string, path: string, at: YNode): void {
    for (const m of template.matchAll(PLACEHOLDER)) {
      const expr = m[1]!.trim();
      let why: string | null = null;
      if (CLIENT_ONLY_ROOT.test(expr)) why = "reads data/appState/appData, which only the browser has";
      else {
        try {
          parseExpression(expr);
        } catch {
          why = "uses syntax outside what the server evaluates";
        }
      }
      if (why !== null) {
        this.issue(
          this.warnings,
          "proxy_unsafe_template",
          "${" + expr + "} " + why + ": if this source is proxied (proxy: true, or an environment flips it) it is sent empty.",
          path,
          this.mark(at),
        );
      }
    }
  }

  /** A url whose HOST a client value would choose: the proxied leg refuses to call it. */
  private originSafe(template: string, path: string, at: YNode): void {
    const expr = clientChosenOrigin(template);
    if (expr !== undefined) {
      this.issue(
        this.warnings,
        "proxy_unsafe_template",
        "${" +
          expr +
          "} chooses the origin of the url: only a ${secret.X} may name the host, so if this source is proxied (proxy: true, or an environment flips it) the call is refused.",
        path,
        this.mark(at),
      );
    }
  }

  private resolves(known: Predicate | undefined, name: string, code: string, message: string, path: string, at: YNode): void {
    if (known && !known(name)) this.issue(this.warnings, code, message, path, this.mark(at));
  }

  // ── helpers ──────────────────────────────────────────────────────────────────────────────

  private get(mapping: YAMLMap, key: string): YNode | undefined {
    for (const pair of mapping.items as Pair<unknown, unknown>[]) {
      const k = this.deref(pair.key);
      if (k && isScalar(k) && rawText(k) === key) return this.deref(pair.value);
    }
    return undefined;
  }

  private has(mapping: YAMLMap, key: string): boolean {
    return this.get(mapping, key) !== undefined;
  }

  private count(): boolean {
    if (this.aborted) return false;
    this.visited++;
    if (this.visited > MAX_NODES) {
      this.tooComplex();
      return false;
    }
    return true;
  }

  private tooComplex(): void {
    if (this.aborted) return;
    this.aborted = true;
    this.issue(this.errors, "too_complex", `The YAML is too complex to validate (more than ${MAX_NODES} nodes).`, "$", undefined);
  }

  private wrongType(node: Exclude<YNode, null>, expectedText: string, path: string): void {
    this.issue(this.errors, "wrong_type", `Expected ${expectedText}, found ${found(node)}.`, path, this.mark(node));
  }

  private issue(into: Issue[], code: string, message: string, path: string, mark: Mark): void {
    const entry: Issue = { code, message, path };
    if (mark) {
      entry.line = mark.line;
      entry.column = mark.col;
    }
    into.push(entry);
  }
}

// ── scalar typing (normative, see the header) ─────────────────────────────────────────────────

function rawText(s: Scalar): string {
  const v = s.value;
  return v === null || v === undefined ? "" : String(v);
}

function isPlain(s: Scalar): boolean {
  return !s.type || s.type === "PLAIN";
}

function isNull(node: YNode): boolean {
  if (node === null) return true;
  if (!isScalar(node) || !isPlain(node)) return false;
  const v = rawText(node);
  return v === "" || v === "~" || v.toLowerCase() === "null";
}

function scalarText(node: YNode | undefined): string | null {
  return node && isScalar(node) && !isNull(node) ? rawText(node) : null;
}

function typesOf(schema: Json): string[] {
  const t = schema["type"];
  if (t === undefined || t === null) return [];
  return Array.isArray(t) ? t.map(asText) : [asText(t)];
}

function fits(node: Exclude<YNode, null>, types: string[]): boolean {
  for (const type of types) {
    let ok: boolean;
    if (type === "object") ok = isMap(node);
    else if (type === "array") ok = isSeq(node);
    else if (type === "string") ok = isScalar(node);
    else if (type === "boolean") ok = isScalar(node) && ["true", "false"].includes(rawText(node).toLowerCase());
    else if (type === "integer") ok = isScalar(node) && INT.test(rawText(node).trim());
    else if (type === "number") ok = isScalar(node) && (INT.test(rawText(node).trim()) || FLOAT.test(rawText(node).trim()));
    else ok = true;
    if (ok) return true;
  }
  return false;
}

const WORDS: Record<string, string> = {
  string: "a string",
  boolean: "a boolean",
  integer: "an integer",
  number: "a number",
  object: "a mapping",
  array: "a list",
};

function expected(types: string[]): string {
  const words = types.map((t) => WORDS[t] ?? t);
  if (words.length === 1) return words[0]!;
  return words.slice(0, -1).join(", ") + " or " + words[words.length - 1];
}

function found(node: Exclude<YNode, null>): string {
  if (isMap(node)) return "a mapping";
  if (isSeq(node)) return "a list";
  return quote(rawText(node));
}

/** A value in a message: double-quoted, with `\` and `"` escaped. */
// ── a step's when: (the browser's evaluateCondition, libs/mateu expression.ts) ──────────────

const STEP_DEFS = new Set(["Navigate", "Emit", "CloseOverlay", "RunAction", "MarkClean", "MarkDirty"]);
export const CONDITION_METHODS = ["includes", "startsWith", "endsWith", "toLowerCase", "toUpperCase", "trim"];
export const CONDITION_MATH = ["abs", "min", "max", "round", "floor", "ceil"];
const CALL = /(Math\s*\.\s*)?(\.\s*|\?\.\s*)?([A-Za-z_$][A-Za-z0-9_$]*)\s*\(/g;
const PAGE_READ = /(?<![A-Za-z0-9_$.])(state|data)\s*(\?\.|\.|\[)/;
const STRING_LITERAL = /'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"|`(?:[^`\\]|\\.)*`/g;

function stripStrings(expr: string): string {
  return expr.replace(STRING_LITERAL, "''");
}

/** The first call or arrow a condition may not use, in words; null when there is none. */
export function unsupportedConditionCall(expr: string): string | null {
  const code = stripStrings(expr);
  if (code.includes("=>")) return "a function (=>)";
  for (const m of code.matchAll(CALL)) {
    const name = m[3];
    if (m[1] !== undefined) {
      if (!CONDITION_MATH.includes(name)) return `Math.${name}()`;
    } else if (m[2] !== undefined) {
      if (!CONDITION_METHODS.includes(name)) return `.${name}()`;
    } else if (name !== "Math") {
      return `${name}()`;
    }
  }
  return null;
}

export function quote(value: string): string {
  return '"' + value.replace(/\\/g, "\\\\").replace(/"/g, '\\"') + '"';
}

/** A JSONPath segment for a mapping key. */
export function segment(key: string): string {
  if (IDENTIFIER.test(key)) return "." + key;
  return "['" + key.replace(/\\/g, "\\\\").replace(/'/g, "\\'") + "']";
}

/**
 * The closest candidate (case-insensitive; equal ignoring case first, else the smallest edit
 * distance ≤ 2 that is also smaller than the value's length; ties go to the earlier one), or null.
 */
export function suggest(value: string, candidates: string[]): string | null {
  const lower = value.toLowerCase();
  for (const c of candidates) if (c.toLowerCase() === lower) return c;
  let best: string | null = null;
  let bestDistance: number | null = null;
  for (const c of candidates) {
    const d = levenshtein(lower, c.toLowerCase());
    if (bestDistance === null || d < bestDistance) {
      bestDistance = d;
      best = c;
    }
  }
  if (best !== null && bestDistance !== null && bestDistance <= 2 && bestDistance < [...value].length) return best;
  return null;
}

export function levenshtein(a: string, b: string): number {
  const A = [...a];
  const B = [...b];
  let previous = Array.from({ length: B.length + 1 }, (_, i) => i);
  for (let i = 1; i <= A.length; i++) {
    const current = [i, ...new Array<number>(B.length).fill(0)];
    for (let j = 1; j <= B.length; j++) {
      const cost = A[i - 1] === B[j - 1] ? 0 : 1;
      current[j] = Math.min(current[j - 1]! + 1, previous[j]! + 1, previous[j - 1]! + cost);
    }
    previous = current;
  }
  return previous[B.length]!;
}

function constOf(branch: Json): string | null {
  const c = (((branch["properties"] as Json) ?? {})["type"] as Json | undefined)?.["const"];
  return typeof c === "string" ? c : null;
}

/** Jackson's `asText` of a schema value. */
function asText(value: unknown): string {
  if (typeof value === "boolean") return value ? "true" : "false";
  if (value === null || value === undefined) return "null";
  return String(value);
}

function blank(s: string | null | undefined): boolean {
  return s === null || s === undefined || !s.trim();
}

function capitalize(s: string): string {
  return s.slice(0, 1).toUpperCase() + s.slice(1);
}

export { TooComplex };
