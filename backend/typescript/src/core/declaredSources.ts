// The REST sources a view declares in code, and what of them the client may see (Java's RestSourceResolver and
// FieldMapper.mapRestDataSource).
import { stripUndefined, type Json } from "../dtos/build.js";
import { classMarker } from "../uidl/meta.js";
import type { DeclaredRestSource, RestActionSpec, RestSourceSupplier } from "../uidl/restSources.js";
import { camelCase } from "./naming.js";
import { methodsWith, viewFields } from "./reflection.js";
import type { RestDataSource } from "./restSources.js";
import { currentRequest } from "./request.js";
import { policyOf } from "./stepUp.js";

interface Spec {
  source?: string;
  url?: string;
  method?: string;
  headers?: Record<string, string>;
  body?: string;
  itemsPath?: string;
  valuePath?: string;
  labelPath?: string;
  proxy?: boolean;
}

/** A marker's spec as a descriptor. By reference, only what is written here travels, so that it wins over the entry. */
export function declaredSource(spec: Spec, defaultMethod: string): RestDataSource {
  const ref = spec.source?.trim() || undefined;
  return stripUndefined({
    ref,
    url: spec.url || undefined,
    method: spec.method ?? (ref ? undefined : defaultMethod),
    headers: spec.headers,
    body: spec.body || undefined,
    itemsPath: spec.itemsPath || undefined,
    valuePath: spec.valuePath,
    labelPath: spec.labelPath,
    proxy: spec.proxy || undefined,
  }) as RestDataSource;
}

const isProxied = (source: RestDataSource): boolean => Boolean(source.proxy || currentRequest().restSources?.resolve(source)?.proxy);

/** The descriptor on the wire: a proxied source's headers and body stay on the server, also when the catalogue entry it
 *  names is the proxied one. */
export function sourceForClient(source: RestDataSource): Json {
  const out = { ...source } as Json;
  if (isProxied(source)) {
    delete out["headers"];
    delete out["body"];
  }
  return stripUndefined(out);
}

export function restActionWire(spec: RestActionSpec): Json {
  return stripUndefined({
    source: sourceForClient(declaredSource(spec, "POST")),
    successMessage: spec.successMessage || undefined,
    resultPath: spec.resultPath || undefined,
    successRoute: spec.successRoute || undefined,
    forEachSelectedRow: spec.forEachSelectedRow || undefined,
  });
}

const supplied = (instance: object | undefined): DeclaredRestSource[] => {
  const fn = (instance as Partial<RestSourceSupplier> | undefined)?.declaredRestSources;
  return typeof fn === "function" ? (fn.call(instance) ?? []).filter((d) => d?.source) : [];
};

/** Every source a view declares: what its supplier says first, then the decorators. */
export function declaredSources(cls: Function, instance?: object): DeclaredRestSource[] {
  const out: DeclaredRestSource[] = [...supplied(instance)];
  const listing = classMarker<Spec>(cls, "restListing");
  if (listing) out.push({ kind: "rows", source: declaredSource(listing, "GET") });
  const data = classMarker<Spec>(cls, "restData");
  if (data) out.push({ kind: "data", source: declaredSource(data, "GET") });
  for (const f of viewFields(cls)) {
    const spec = f.marker<Spec>("restOptions");
    if (spec) out.push({ kind: "options", id: f.name, source: declaredSource(spec, "GET") });
  }
  for (const m of methodsWith(cls, "restAction")) out.push({ kind: "action", id: camelCase(m.name), source: declaredSource(m.markers["restAction"] as Spec, "POST") });
  return out;
}

/** The `__restfetch__` action a view with a proxied source advertises. */
export function proxyActions(cls: Function, instance?: object): Json[] {
  for (const m of methodsWith(cls, "restAction")) {
    const id = camelCase(m.name);
    if (policyOf(cls, m.markers, id) && !isProxied(declaredSource(m.markers["restAction"] as Spec, "POST")))
      throw new Error(`@stepUp on ${cls.name}.${m.name}: the browser makes its call, which the server cannot hold. Declare its @restAction with proxy: true`);
  }
  const proxied = declaredSources(cls, instance).some((d) => isProxied(d.source));
  return proxied ? [{ id: "__restfetch__" }] : [];
}

/** A decorator that needs another kind of view is not ignored. */
export function refuseRestMarker(cls: Function, name: "restListing" | "restData", where: string): void {
  if (classMarker(cls, name)) throw new Error(`@${name} on ${cls.name}: it belongs on ${where}`);
}
