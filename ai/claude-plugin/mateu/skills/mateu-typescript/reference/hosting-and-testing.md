# Hosting and testing (TypeScript)

## Adapters

`MateuHttp` is framework-neutral; one adapter plugs it in:

| Host | Import | Use |
|---|---|---|
| node:http | `@mateu-io/server/node` | `mateuNodeServer(mateu).listen(8080)` |
| Express | `@mateu-io/server/express` | `app.use(mateuExpress(mateu))` |
| Fastify | `@mateu-io/server/fastify` | `await app.register(mateuFastify(mateu))` |
| Hono | `@mateu-io/server/hono` | `app.use("*", mateuHono(mateu))` |
| Web `fetch` | `@mateu-io/server/fetch` | `mateuFetchHandler(mateu)` |

Options of `new MateuHttp(classes, options)`: `baseUrl`, `corsOrigins` (CORS is off without it),
`ui`, `title`, `dev`, `translator`, `uploadsSecret` (set it with several instances).

**Identity**: every adapter takes `{ identity: (req) => ({ name, roles, groups, scopes, permissions }) | null }`:
what your authentication established. `@eyesOnly`, `@readOnlyUnless`, `@disabledUnless` use it.

## Tests

`@mateu-io/server/testing` drives a UI like a renderer, with no browser:

```ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { MateuTest } from "@mateu-io/server/testing";
import { Home, Products, Shell } from "./views.js";

const mateu = MateuTest.start([Shell, Home, Products]);

test("a product is created", async () => {
  const screen = await mateu.open("/products");
  await screen.button("New").press();
  await screen.field("id").set("P-010");
  await screen.field("name").set("Tamper");
  await screen.button("Save").press();
  assert.equal((await mateu.open("/products")).listing().row("Tamper").get("name"), "Tamper");
});
```
