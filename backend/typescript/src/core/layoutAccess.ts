// What a YAML layout says of who may see, change or run what holds for the view class its route binds, whatever
// address and type a request names it with (Java's YamlUidlLoader.guard, Python's _guard_yaml_access).
import type { AccessGate } from "../uidl/decorators.js";
import { MateuForbiddenException } from "../uidl/messages.js";
import { hide, lock } from "./fieldAccess.js";
import type { RunActionRq } from "./request.js";
import type { RouteRegistry, YamlSpecs } from "./yaml.js";

/** `rq` as its caller may send it to the classes it may run: without what the layouts of those classes hide or
 *  lock. An action one of them refuses the caller is refused. `types`: each class, and the ones its rows are of. */
export function withLayoutAccess(
  rq: RunActionRq,
  types: { type: Function; rows: Function[]; routes: string[]; above: { type: Function; routes: string[] }[] }[],
  named: (viewModel: string) => Function | undefined,
  routes: RouteRegistry,
  specs: YamlSpecs,
  authorized: (g: AccessGate | undefined) => boolean,
  unreadable: { sources?: string; refuse: (problem: string) => never },
): RunActionRq {
  if (!specs.directory) return rq;
  const at = new Set(types.flatMap(({ type, routes: own }) => routes.foreignBindingsOf((viewModel) => named(viewModel) === type, rq.route, authorized, own, (at) => specs.deepest(at) === at) ?? []));
  const own = specs.deepest(rq.route);
  if (own !== undefined) at.add(own);
  // what is said of a class is said of the ones that extend it, at any route; whose routes may be opened is not
  for (const { above } of types)
    for (const { type, routes: declared } of above)
      for (const route of routes.bindingsOf((viewModel) => named(viewModel) === type, declared.filter((r) => specs.deepest(r) === r))) at.add(route);
  for (const route of at) {
    const problem = specs.problemOf(route, unreadable.sources);
    if (problem) unreadable.refuse(problem);
  }
  if (!types.length) return rq;
  const locked = new Set<string>();
  const hidden = new Set<string>();
  const asked = rq.actionId === "__restfetch__" ? String(rq.parameters?.["_sourceId"] ?? "") : rq.actionId;
  for (const route of at) {
    const spec = specs.specFor(route, authorized);
    if (!spec) continue;
    if (asked && spec.refusedActions.includes(asked)) throw new MateuForbiddenException(`action '${asked}' not allowed for caller: the layout of '${route}', or actions.yaml, declares access they do not satisfy`);
    for (const name of spec.hiddenFields) hidden.add(name);
    for (const name of spec.lockedFields) locked.add(name);
  }
  if (!locked.size) return rq;
  for (const cls of types.flatMap(({ type, rows }) => [type, ...rows])) {
    hide(cls, [...hidden]);
    lock(cls, [...locked]);
  }
  return { ...rq, componentState: without(rq.componentState ?? {}, locked) };
}

/** What the layouts of the routes that open `type` hide from the caller, or lock, where ANOTHER page shows it: at
 *  one of its own routes, that one's; anywhere else, all of them. `routes`: the ones the class declares. */
export function accessElsewhere(
  type: Function,
  own: string[],
  route: string | null | undefined,
  named: (viewModel: string) => Function | undefined,
  routes: RouteRegistry,
  specs: YamlSpecs,
  authorized: (g: AccessGate | undefined) => boolean,
  unreadable: { sources?: string; refuse: (problem: string) => never },
): { hidden: string[]; locked: string[]; refused: string[]; routes: string[] } | undefined {
  if (!specs.directory) return undefined;
  const binds = (viewModel: string) => named(viewModel) === type;
  const defined = (at: string) => specs.deepest(at) === at;
  const every = routes.bindingsOf(binds, own.filter(defined));
  if (!every.length) return undefined;
  const at = specs.deepest(route);
  const foreign = routes.foreignBindingsOf(binds, route, authorized, own, defined);
  const hidden = new Set<string>();
  const locked = new Set<string>();
  const refused = new Set<string>();
  const from: string[] = [];
  for (const each of foreign ?? (at !== undefined && every.includes(at) ? [at] : every)) {
    const problem = specs.problemOf(each, unreadable.sources);
    if (problem) unreadable.refuse(problem);
    const spec = specs.specFor(each, authorized);
    if (!spec) continue;
    for (const name of spec.hiddenFields) hidden.add(name);
    for (const name of spec.lockedFields) locked.add(name);
    for (const id of spec.refusedActions) refused.add(id);
    if (spec.hiddenFields.length) from.push(each);
  }
  return { hidden: [...hidden], locked: [...locked], refused: [...refused], routes: from };
}

/** `state` without `names`, however the request spells them: nested, or flattened with dashes or dots. */
function without(state: Record<string, unknown>, names: Set<string>, prefix = ""): Record<string, unknown> {
  const taken = (path: string): boolean => names.has(path) || (path.includes("-") && taken(path.slice(0, path.lastIndexOf("-"))));
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(state)) {
    const path = prefix + key.replaceAll(".", "-");
    if (taken(path)) continue;
    const inside = value && typeof value === "object" && !Array.isArray(value) && [...names].some((name) => name.startsWith(path + "-"));
    out[key] = inside ? without(value as Record<string, unknown>, names, path + "-") : value;
  }
  return out;
}
