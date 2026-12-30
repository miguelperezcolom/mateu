// REST sources declared in code (Java's @RestSource, @RestListing, @RestData, @RestAction, RestSourceSupplier and
// RestSourceCatalogSupplier). The browser calls the endpoint itself, unless `proxy` is set: then the server makes the
// call, and the headers and the body (where a `${secret.X}` is written) never reach the browser.
//
//   @restSource({ name: "countries", url: "https://api.example.com/countries", itemsPath: "data" })
//   @ui("countries") @restListing({ source: "countries" })
//   class Countries extends Listing(Country) { search() { return []; } }
import { marker } from "./meta.js";
import type { RestDataSource, RestSourceEntry } from "../core/restSources.js";

interface RestCall {
  /** A catalogue entry by name, instead of `url`; what is declared here wins over the entry's. */
  source?: string;
  url?: string;
  method?: string;
  headers?: Record<string, string>;
  body?: string;
  proxy?: boolean;
}

export interface RestListingSpec extends RestCall {
  /** Dot path to the array in the answer. */
  itemsPath?: string;
  /** Where a row click goes, e.g. "orders/${row.id}". */
  rowRoute?: string;
}

export interface RestDataSpec extends RestCall {
  /** Dot path to the object of the answer merged into the form; blank = the whole answer. */
  resultPath?: string;
}

export interface RestActionSpec extends RestCall {
  successMessage?: string;
  resultPath?: string;
  successRoute?: string;
  /** Called once per selected row of a listing. */
  forEachSelectedRow?: boolean;
}

/** A catalogue entry declared in code; the specs' `sources.yaml` wins over it by name. */
export type RestSourceSpec = Omit<RestSourceEntry, "source"> & Omit<RestDataSource, "ref" | "stepUp" | "unreadable" | "forEachSelectedRow" | "sample">;

/** Class-level and repeatable: one named entry of the app's REST source catalogue. */
export const restSource = (spec: RestSourceSpec) => {
  const { name, provenance, fields, totalPath, description, sample, stepUp, ...source } = spec;
  if (!name?.trim()) throw new Error("@restSource needs a name");
  const entry: RestSourceEntry = { name: name.trim(), source: { method: "GET", valuePath: "value", labelPath: "label", ...source }, provenance, fields, totalPath, description, sample, stepUp };
  return marker({ [`restSource:${entry.name}`]: entry });
};

/** A listing whose rows the browser (or, proxied, the server) takes from a REST endpoint: `search` is never called. */
export const restListing = (spec: RestListingSpec) => marker({ restListing: spec });

/** A form whose values are loaded from a REST endpoint when it opens. */
export const restData = (spec: RestDataSpec) => marker({ restData: spec });

/** A button that calls a REST endpoint instead of its method (compose with `@button()` / `@toolbar()`). */
export const restAction = (spec: RestActionSpec) => marker({ restAction: spec });

/** A source a view builds at runtime, so that it too can be proxied. */
export interface DeclaredRestSource {
  kind: "options" | "rows" | "action" | "data";
  id?: string;
  source: RestDataSource;
}

/** A view that declares sources at runtime. Build them from what the SERVER holds, never from the request. */
export interface RestSourceSupplier {
  declaredRestSources(): DeclaredRestSource[];
}

/** A class of the app (made with no arguments) contributing entries to the catalogue. */
export abstract class RestSourceCatalogSupplier {
  abstract restSources(): RestSourceEntry[];
}
