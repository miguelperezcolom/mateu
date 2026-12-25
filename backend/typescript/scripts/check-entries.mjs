#!/usr/bin/env node
// The package as an application loads it: what `npm run build` left in dist, by the names in package.json's
// `exports`, each load in a process of its own. A module that reads an imported class while it loads works or
// not depending on which entry comes first, and the tests, which import from src, never see it.
//
// Each entry alone, every pair in both orders, and a page answered over HTTP with `@mateu-io/server` first.
import { execFile } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { availableParallelism, tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const pkg = JSON.parse(readFileSync(join(here, "package.json"), "utf8"));
const entries = Object.keys(pkg.exports).map((e) => pkg.name + e.slice(1));

const load = (...names) => names.map((n) => `await import(${JSON.stringify(n)});`).join("\n");
const cases = [
  ...entries.map((e) => [`${e}`, load(e)]),
  ...entries.flatMap((a) => entries.filter((b) => b !== a).map((b) => [`${a}, then ${b}`, load(a, b)])),
];

// a page bound to a layout in YAML, and one with no file, of classes that carry no decorator
const specs = mkdtempSync(join(tmpdir(), "mateu-entries-"));
writeFileSync(join(specs, "routes.yaml"), "type: Routes\nroutes:\n  - {route: with-layout, viewModel: Page, layout: page.yaml}\n  - {route: without, viewModel: Bare}\n");
writeFileSync(
  join(specs, "page.yaml"),
  "layout:\n  type: VerticalLayout\n  content:\n    - {type: FormField, id: open, label: Open, dataType: string}\n    - {type: FormField, id: kept, label: Kept, dataType: string, eyesOnly: {roles: [boss]}}\n",
);
cases.push([
  "a page over HTTP",
  `import { MateuHttp } from "@mateu-io/server";
import { mateuNodeServer } from "@mateu-io/server/node";
class Page { open = "OPEN-page"; kept = "HIDDEN-page"; }
class Bare { open = "OPEN-bare"; }
const server = mateuNodeServer(new MateuHttp([Page, Bare], { specsDirectory: ${JSON.stringify(specs)} })).listen(0, "127.0.0.1");
await new Promise((ready) => server.once("listening", ready));
try {
  for (const [route, text] of [["with-layout", "OPEN-page"], ["without", "OPEN-bare"]]) {
    const answer = await fetch(\`http://127.0.0.1:\${server.address().port}/mateu/v3/sync/\${route}\`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ route: "/" + route, consumedRoute: "_empty", actionId: "", serverSideType: "", componentState: {}, parameters: {}, initiatorComponentId: "x" }),
    });
    const body = await answer.text();
    if (answer.status !== 200 || !body.includes(text) || body.includes("HIDDEN")) throw new Error(\`\${route} answered \${answer.status}: \${body.slice(0, 600)}\`);
  }
} finally {
  server.closeAllConnections();
  server.close();
}`,
]);

const run = ([name, code]) =>
  new Promise((done) => {
    execFile(process.execPath, ["--input-type=module", "-e", code], { cwd: here, timeout: 60_000 }, (error, _out, err) => {
      const why = error && ((err || error.message).split("\n").find((l) => /^\w*Error/.test(l)) ?? (err || error.message).trim());
      done(why ? `${name}: ${why}` : undefined);
    });
  });

const failed = [];
const pending = [...cases];
try {
  await Promise.all(
    Array.from({ length: Math.min(8, availableParallelism()) }, async () => {
      for (let next = pending.shift(); next; next = pending.shift()) {
        const why = await run(next);
        if (why) failed.push(why);
      }
    }),
  );
} finally {
  rmSync(specs, { recursive: true, force: true });
}
for (const why of failed) console.error(`FAILED  ${why}`);
console.log(`${cases.length - failed.length} of ${cases.length} ways to load the package work`);
process.exitCode = failed.length ? 1 : 0;
