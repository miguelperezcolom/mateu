// The registered views: every `@ui` / `@app` class, resolved by the request's serverSideType or
// route (the analogue of Java's routed class providers, .NET's and Python's MateuRegistry).
import { crudElementType, listingTypes } from "../uidl/crud.js";
import { classMarker, ownMarker } from "../uidl/meta.js";
import { trimSlashes } from "./paths.js";
import { ContentSlotKeyError, contentSlotsOf, type ContentSlotDeclaration } from "./microfrontends.js";

export function normalizeRoute(route: string | null | undefined): string {
  // a query (or a fragment) is no part of the route
  const r = trimSlashes((route ?? "").split("?")[0]!.split("#")[0]!);
  return ["", "_empty", "_no_route", "_no_home_route"].includes(r) ? "" : r;
}

/** The wire name of a class: its name (unique within a registry). */
export function typeName(cls: Function): string {
  return cls.name;
}

/** Whether a class has decorators of its own, and not only the ones of a parent. */
function declares(cls: Function): boolean {
  return Object.prototype.hasOwnProperty.call(cls, Symbol.metadata as symbol);
}

export class MateuRegistry {
  private readonly byName = new Map<string, Function>();
  private readonly byRoute = new Map<string, Function>();
  // The route each class declares or inherits: the one that answers it (byRoute) is one of them.
  private readonly declared = new Map<Function, string>();
  private readonly mounts: string[] = [];
  appType?: Function;
  /** The `@contentSlot` fields of the registered classes, by key (a malformed or repeated key fails registration). */
  readonly contentSlots = new Map<string, ContentSlotDeclaration>();

  constructor(classes: Function[] = []) {
    for (const c of classes) this.register(c);
  }

  register(cls: Function): void {
    const name = typeName(cls);
    const existing = this.byName.get(name);
    if (existing && existing !== cls) {
      throw new Error(`Two registered classes are called ${name}: the wire names a view by its class name, rename one`);
    }
    this.registerContentSlots(cls);
    this.byName.set(name, cls);
    const route = ownMarker<string>(cls, "ui");
    if (route !== undefined) {
      const norm = normalizeRoute(route);
      this.declared.set(cls, norm);
      // a class with no decorator of its own has its parent's: it does not take the route of the one that declares it
      const there = this.byRoute.get(norm);
      if (!there || declares(cls) || !declares(there)) this.byRoute.set(norm, cls);
      if (classMarker(cls, "app") !== undefined) {
        if (!this.appType || (norm === "" && (declares(cls) || !declares(this.appType) || this.declared.get(this.appType) !== ""))) this.appType = cls;
        if (norm) this.mounts.push(norm);
      }
    }
  }

  /** Records the content slots `cls` and its bases declare; the same declaration seen twice is not a duplicate. */
  private registerContentSlots(cls: Function): void {
    for (let c: Function | null = cls; c && c !== Function.prototype && c !== Object; c = Object.getPrototypeOf(c)) {
      for (const slot of contentSlotsOf(c)) {
        const previous = this.contentSlots.get(slot.key);
        if (previous && (previous.declaredIn !== slot.declaredIn || previous.field !== slot.field)) {
          throw new ContentSlotKeyError(`ContentSlot key '${slot.key}' of ${slot.declaredIn}.${slot.field} is already used by ${previous.declaredIn}.${previous.field}`);
        }
        this.contentSlots.set(slot.key, slot);
      }
    }
  }

  /** Every registered class. */
  classes(): Function[] {
    return [...this.byName.values()];
  }

  byTypeName(name: string | null | undefined): Function | undefined {
    return name ? this.byName.get(name) : undefined;
  }

  /** The routes a class declares or inherits, also as an app's mount serves them. */
  routesOf(cls: Function): string[] {
    const route = this.declared.get(cls);
    const own = route === undefined ? [] : [route];
    return [...own, ...this.mounts.flatMap((mount) => own.filter(Boolean).map((r) => `${mount}/${r}`))];
  }

  routeOf(cls: Function): string | undefined {
    for (const [r, c] of this.byRoute) if (c === cls) return r;
    return undefined;
  }

  resolve(serverSideType: string | null | undefined, route: string | null | undefined): Function | undefined {
    if (serverSideType && this.byName.has(serverSideType)) return this.byName.get(serverSideType);
    const norm = normalizeRoute(route);
    let found = this.at(norm);
    const relative = this.underMount(norm);
    if (relative !== undefined) found = this.at(relative) ?? found;
    return found ?? (norm === "" ? this.appType : undefined);
  }

  /** The view declaring `path`: literally, else by a `@ui` route with `:parameters` (Java's `@UI("/things/:id")`). */
  private at(path: string): Function | undefined {
    const literal = this.byRoute.get(path);
    if (literal) return literal;
    const pattern = this.patternAt(path);
    return pattern === undefined ? undefined : this.byRoute.get(pattern);
  }

  /** The declared route with parameters `path` is a concrete form of: the one with the fewest. A parameter is
   *  never empty (the root is no `/:id`), nor the `new` of the list above it. */
  private patternAt(path: string): string | undefined {
    if (!path) return undefined;
    const segments = path.split("/");
    let found = [...this.byRoute.keys()].filter((route) => {
      const parts = route.split("/");
      return route.includes(":") && parts.length === segments.length && parts.every((p, i) => (p.startsWith(":") ? segments[i] !== "" : p === segments[i]));
    });
    if (found.length && this.screenOfAList(segments)) found = found.filter((route) => !route.split("/").pop()!.startsWith(":"));
    const parameters = (route: string) => route.split(":").length;
    return found.sort((a, b) => parameters(a) - parameters(b) || (a < b ? -1 : a > b ? 1 : 0))[0];
  }

  /** The crud or listing whose own `/new` or `/{id}/edit` the path is, with its route. */
  private screenOfAList(segments: string[]): [Function, string] | undefined {
    const last = segments[segments.length - 1];
    const above = last === "new" ? segments.slice(0, -1) : last === "edit" ? segments.slice(0, -2) : [];
    const owner = above.length ? this.at(above.join("/")) : undefined;
    return owner && (crudElementType(owner) || listingTypes(owner)) ? [owner, above.join("/")] : undefined;
  }

  /** The values of the parameters of the `@ui` route answering `route` (itself, or a page below it, such as a
   *  crud's record); empty when a literal route does. */
  pathParams(route: string | null | undefined): Record<string, string> {
    const found = this.resolveByPrefix(route);
    if (!found || this.byRoute.has(found[1])) return {};
    const pattern = this.patternAt(found[1]);
    if (pattern === undefined) return {};
    const values = found[1].split("/");
    return Object.fromEntries(pattern.split("/").flatMap((p, i) => (p.startsWith(":") ? [[p.slice(1), values[i]!]] : [])));
  }

  /** The route `cls` declares as `route` spells it: the parameters of `cust/:parent/orders` are those of the
   *  page asked for (`cust/42/orders/o1/edit`). */
  baseOf(cls: Function, route: string | null | undefined): string {
    const declared = normalizeRoute(classMarker<string>(cls, "ui"));
    if (!declared.includes(":")) return "/" + declared;
    const pattern = declared.split("/");
    const norm = normalizeRoute(route);
    for (const path of [norm, ...this.mounts.filter((m) => norm.startsWith(m + "/")).map((m) => norm.slice(m.length + 1))]) {
      const here = path.split("/").slice(0, pattern.length);
      if (here.length === pattern.length && pattern.every((p, i) => p.startsWith(":") || p === here[i])) return "/" + here.join("/");
    }
    return "/" + declared;
  }

  /** `norm` without the mount of a registered app it starts with; undefined when it starts with none, or names a
   *  registered route as it is (that one wins; one with parameters does not over a page the mount serves by name). */
  underMount(norm: string): string | undefined {
    if (this.byRoute.has(norm)) return undefined;
    for (const mount of this.mounts) {
      if (!norm.startsWith(mount + "/")) continue;
      const relative = norm.slice(mount.length + 1);
      if (this.patternAt(norm) !== undefined && !this.namesARoute(relative)) return undefined;
      return relative;
    }
    return undefined;
  }

  /** Whether `path`, or a page above it, is a declared route with no parameters. */
  private namesARoute(path: string): boolean {
    const parts = path.split("/");
    return parts.some((_, i) => this.byRoute.has(parts.slice(0, i + 1).join("/")));
  }

  /** The registered view whose route is the longest prefix of `route` (CRUD sub-routes). */
  resolveByPrefix(route: string | null | undefined): [Function, string] | undefined {
    const norm = normalizeRoute(route);
    const relative = this.underMount(norm);
    if (relative !== undefined) {
      const r = this.resolveByPrefix(relative);
      if (r) return r;
    }
    const parts = norm === "" ? [] : norm.split("/");
    for (let n = parts.length; n > 0; n--) {
      const prefix = parts.slice(0, n).join("/");
      const cls = this.at(prefix);
      if (cls) {
        const screen = n < parts.length && !this.byRoute.has(prefix) ? this.screenOfAList(parts) : undefined;
        return screen ?? [cls, prefix];
      }
    }
    return undefined;
  }
}
