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
  types: { type: Function; rows: Function[]; routes: string[] }[],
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
