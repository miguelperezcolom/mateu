// The registered views: every `@ui` / `@app` class, resolved by the request's serverSideType or
// route (the analogue of Java's routed class providers, .NET's and Python's MateuRegistry).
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
    if (this.byRoute.has(norm)) return this.byRoute.get(norm);
    const relative = this.underMount(norm);
    if (relative !== undefined && this.byRoute.has(relative)) return this.byRoute.get(relative);
    return norm === "" ? this.appType : undefined;
  }

  underMount(norm: string): string | undefined {
    if (this.byRoute.has(norm)) return undefined;
    for (const mount of this.mounts) if (norm.startsWith(mount + "/")) return norm.slice(mount.length + 1);
    return undefined;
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
      const cls = this.byRoute.get(prefix);
      if (cls) return [cls, prefix];
    }
    return undefined;
  }
}
