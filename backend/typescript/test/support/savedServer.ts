// A server over the classes and the definition files of one case of conformance/who-sees-what/places.json.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { onTestFinished } from "vitest";
import { MateuHttp } from "../../src/http/server.js";

export type J = Record<string, any>;
export const PLACES = JSON.parse(readFileSync(join(__dirname, "../../../../conformance/who-sees-what/places.json"), "utf8")) as J;

export type Ask = (role: string, path: string, action: string, state?: J, how?: { parameters?: J; type?: string }) => Promise<any>;

export function serve(classes: Function[], files: Record<string, string>, names: Record<string, string>, type: string): Ask {
  const dir = mkdtempSync(join(tmpdir(), "saved-"));
  onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
  for (const [name, text] of Object.entries(files)) writeFileSync(join(dir, name), Object.entries(names).reduce((t, [mark, cls]) => t.replaceAll(mark, cls), text));
  const http = new MateuHttp(classes as never, { uploadsSecret: "s3cret", specsDirectory: dir, logger: { error: () => {}, warn: () => {} } } as never);
  return async (role, path, action, state = {}, how = {}) => {
    const route = path.split("?")[0]!;
    const body = { route: path, consumedRoute: "/" + route.split("/")[1], serverSideType: how.type ?? type, actionId: action, componentState: state, appState: {}, parameters: how.parameters ?? {}, initiatorComponentId: "x" };
    const r = await http.handle({ method: "POST", path: `/mateu/v3/sync${path}`, headers: { "content-type": "application/json" }, body: Buffer.from(JSON.stringify(body)), principal: { name: role, roles: [role] } } as never);
    return JSON.parse(Buffer.from((r as { body: Uint8Array }).body).toString());
  };
}

/** The state a form came with. */
export function stateOf(answer: unknown): J {
  const found: J = {};
  const walk = (node: unknown): void => {
    if (Array.isArray(node)) return node.forEach(walk);
    if (!node || typeof node !== "object") return;
    for (const key of ["initialData", "state"]) {
      const held = (node as J)[key];
      if (held && typeof held === "object" && "name" in held) Object.assign(found, structuredClone(held));
    }
    Object.values(node).forEach(walk);
  };
  walk(answer);
  return found;
}

export const made = <T extends object>(cls: new () => T, values: J): T => Object.assign(new cls(), structuredClone(values));
export const plain = (value: unknown): any => JSON.parse(JSON.stringify(value));

export const at = (root: any, path: (string | number)[]): any => path.reduce((held, step) => held[step], root);

/** The change of the case, in what is posted and in what is to be stored. What a nested field edits travels under
 *  its own key too. */
export function applyCase(said: J, state: J, expected: J, fresh: J): void {
  if (said["order"]) {
    const [path, order] = said["order"] as [string[], number[]];
    for (const root of [state, expected]) {
      const rows = at(root, path);
      rows.splice(0, rows.length, ...order.map((i) => rows[i]));
    }
  }
  if (said["add"]) {
    const [path, row] = said["add"] as [(string | number)[], J];
    at(state, path).push({ ...row });
    at(expected, path).push({ ...row, ...fresh });
  }
  if (said["set"]) {
    const [path, value] = said["set"] as [(string | number)[], unknown];
    for (const root of [state, expected]) at(root, path.slice(0, -1))[path.at(-1)!] = value;
    const set = (level: any, rest: (string | number)[]): void => {
      if (!level || typeof level !== "object") return;
      for (let i = 1; i <= rest.length; i++) {
        const key = rest.slice(0, i).join("-");
        if (!(key in level)) continue;
        if (i === rest.length) level[key] = value;
        else set(level[key], rest.slice(i));
      }
    };
    set(state, path);
  }
}
