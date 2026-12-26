// The metadata store behind the authoring decorators (TC39 decorators, stage 3).
//
// Every decorator writes into `context.metadata` (`Symbol.metadata`): one record per class with
// its class markers, its fields' markers and its methods' markers. A subclass's metadata object
// inherits its parent's (prototype chain), so a record is always created OWN and the chain is
// merged when read (base first, the subclass winning).

// Node 22 does not define Symbol.metadata yet: without it TypeScript hands decorators no
// `context.metadata`. Defined here, in the module every app imports its decorators from, so it
// is set before any user class is evaluated.
(Symbol as unknown as { metadata?: symbol }).metadata ??= Symbol.for("Symbol.metadata");

const KEY = Symbol.for("mateu.meta");

export type Markers = Record<string, unknown>;

export interface MemberMeta {
  name: string;
  markers: Markers;
}

export interface ClassMeta {
  markers: Markers;
  fields: Map<string, MemberMeta>;
  methods: Map<string, MemberMeta>;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Ctor<T = any> = abstract new (...args: any[]) => T;

function own(metadata: DecoratorMetadataObject | undefined): ClassMeta {
  if (!metadata) {
    throw new Error(
      "Mateu decorators need TypeScript >= 5.2 standard decorators (no experimentalDecorators) " +
        "and Symbol.metadata: import from '@mateu-io/server' before declaring your classes",
    );
  }
  const m = metadata as Record<symbol, unknown>;
  if (!Object.prototype.hasOwnProperty.call(m, KEY)) {
    m[KEY] = { markers: {}, fields: new Map(), methods: new Map() } satisfies ClassMeta;
  }
  return m[KEY] as ClassMeta;
}

/** Adds markers to the decorated class, field or method (any decorator context). */
export function mark(context: DecoratorContext, markers: Markers): void {
  const record = own(context.metadata);
  if (context.kind === "class") {
    Object.assign(record.markers, markers);
    return;
  }
  const name = String((context as { name: string | symbol }).name);
  const map = context.kind === "method" || context.kind === "getter" ? record.methods : record.fields;
  let member = map.get(name);
  if (!member) {
    member = { name, markers: {} };
    map.set(name, member);
  }
  Object.assign(member.markers, markers);
}

/** Adds `item` to the list marker `key` of the decorated class/field/method, keeping the DECLARATION
 *  order of repeated decorators (they are applied bottom-up, so each one goes first). */
export function prependMarker(context: DecoratorContext, key: string, item: unknown): void {
  const record = own(context.metadata);
  let markers: Markers;
  if (context.kind === "class") markers = record.markers;
  else {
    const name = String((context as { name: string | symbol }).name);
    const map = context.kind === "method" || context.kind === "getter" ? record.methods : record.fields;
    let member = map.get(name);
    if (!member) {
      member = { name, markers: {} };
      map.set(name, member);
    }
    markers = member.markers;
  }
  markers[key] = [item, ...((markers[key] as unknown[] | undefined) ?? [])];
}

/** A decorator usable on a class, a field or a method that only adds markers. */
export function marker(markers: Markers) {
  return (_value: unknown, context: DecoratorContext): void => mark(context, markers);
}

const merged = new WeakMap<object, ClassMeta>();

/** The class's metadata, merged along its prototype chain (base first). */
export function metaOf(cls: Ctor | Function): ClassMeta {
  const cached = merged.get(cls);
  if (cached) return cached;
  const chain: Function[] = [];
  for (let c: Function | null = cls; c && c !== Function.prototype; c = Object.getPrototypeOf(c)) chain.unshift(c);
  const out: ClassMeta = { markers: {}, fields: new Map(), methods: new Map() };
  for (const c of chain) {
    const md = (c as unknown as Record<symbol, unknown>)[Symbol.metadata as symbol] as Record<symbol, unknown> | undefined;
    if (!md || !Object.prototype.hasOwnProperty.call(md, KEY)) continue;
    const rec = md[KEY] as ClassMeta;
    // class markers inherit, like a Python class attribute (ownMarker reads the class alone)
    Object.assign(out.markers, rec.markers);
    for (const [n, f] of rec.fields) out.fields.set(n, { name: n, markers: { ...(out.fields.get(n)?.markers ?? {}), ...f.markers } });
    for (const [n, f] of rec.methods) out.methods.set(n, { name: n, markers: { ...(out.methods.get(n)?.markers ?? {}), ...f.markers } });
  }
  merged.set(cls, out);
  return out;
}

/** A class marker, inherited along the chain (the subclass's wins). */
export function classMarker<T = unknown>(cls: Function, name: string): T | undefined {
  return metaOf(cls).markers[name] as T | undefined;
}

/** A class marker declared on THIS class, not inherited. */
export function ownMarker<T = unknown>(cls: Function, name: string): T | undefined {
  const md = (cls as unknown as Record<symbol, unknown>)[Symbol.metadata as symbol] as Record<symbol, unknown> | undefined;
  if (!md || !Object.prototype.hasOwnProperty.call(md, KEY)) return undefined;
  return (md[KEY] as ClassMeta).markers[name] as T | undefined;
}

/** The fields THIS class declares (not inherited), with their markers. */
export function ownFieldMarkers(cls: Function): Map<string, Markers> {
  // a subclass with no decorators of its own reaches its parent's metadata through the static chain
  if (!Object.prototype.hasOwnProperty.call(cls, Symbol.metadata as symbol)) return new Map();
  const md = (cls as unknown as Record<symbol, unknown>)[Symbol.metadata as symbol] as Record<symbol, unknown> | undefined;
  const out = new Map<string, Markers>();
  if (!md || !Object.prototype.hasOwnProperty.call(md, KEY)) return out;
  for (const [name, member] of (md[KEY] as ClassMeta).fields) out.set(name, member.markers);
  return out;
}
