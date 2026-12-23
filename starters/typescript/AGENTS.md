# AGENTS.md

Guidance for AI coding assistants (Claude Code, Codex, Cursor, Copilot…) working in this project.
`CLAUDE.md` imports this file, so both conventions read the same text.

## What this is

A [Mateu](https://mateu.io) app on **Node (TypeScript, Node 22+)**. Mateu is a **model-driven UI
system**: you declare the model once — classes decorated `@ui(...)` — and Mateu derives the forms,
CRUD screens, navigation and app shell. There is no frontend code to write: this backend answers
the Mateu wire (`POST /mateu/v3/sync/{route}`) and any Mateu renderer renders it.

## Layout

```
package.json            the Mateu package (@mateu/server, built from the Mateu repository) + TypeScript
src/main.ts             the node:http server: new MateuHttp([...views]) + mateuNodeServer
src/views.ts            the UI: the app shell (@app Shell — menu Home, Products), the home page
                        (@ui("/home")) and the model (Product) with its Crud(Product) at /products
src/starter.test.ts     smoke test: the shell and the CRUD answer on the sync endpoint
src/products.ui.test.ts the Products screens tested like a user uses them (@mateu/server/testing, no browser)
```

## Run

```bash
npm install
npm start                                          # sync API on http://localhost:8080
MATEU_UI=mateu-vaadin-<version>.jar npm start      # + the web page at http://localhost:8080
npm test
```

To see the app in a browser, point `MATEU_UI` (or the `ui` option of `MateuHttp`) at the web
renderer: the `io.mateu:mateu-vaadin` jar of your Mateu version from Maven Central
(`curl -LO https://repo1.maven.org/maven2/io/mateu/mateu-vaadin/<version>/mateu-vaadin-<version>.jar`),
or its extracted `static/` folder. Without it the server answers the sync API only.

Inside the Mateu repository `@mateu/server` resolves to `backend/typescript` (a `file:` dependency):
build it first (`cd ../../backend/typescript && npm ci && npm run build`). The TypeScript server isn't
on npm yet: don't install a package with this name from npm. It will be published as `@mateu-io/server`.

## Rules to respect

- **TypeScript standard decorators**: never enable `experimentalDecorators`, no `reflect-metadata`.
- **Fields need a value** (`name = ""`) or a type decorator (`@text() note: string | null = null`,
  `@decimal() price = 0`, `@enumOf(Status) status = …`, `@listOf(Row) rows: Row[] = []`): the type
  is read from the initial value at runtime.
- **View models are per request.** A `@ui` class is instantiated fresh for every request: keep
  shared data in a module-level store or a service, never in instance fields.
- A CRUD is `class X extends Crud(Entity)` implementing `fetch`, `get`, `save` and `delete`.
- **Who chooses the id.** A plain `id` is technical: the new form has no input for it and `save`
  must assign it. Mark it `@editableOnlyWhenCreating()` (as `Product.id` is) when the user types it.
- **Actions are declared.** Only a `@button()`/`@toolbar()`/`@action()` method, or an action id the
  view itself names, runs; any other action id answers 403. Return `this` to re-render.
- **Identity comes from the host**: pass `identity: (req) => …` to the adapter; Mateu never decodes tokens.
- Do not hand-write routes or frontend code for the UI — declare the model.

## References

- Docs: https://mateu.io (TypeScript user manual: https://mateu.io/typescript-user-manual/).
- For AI tools: https://mateu.io/llms.txt (Java-first; the TypeScript decorators are the Java
  annotations in camelCase).
- Source: https://github.com/miguelperezcolom/mateu
