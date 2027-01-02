# Pages and shell (TypeScript)

## App shell

```ts
import { app, menuItem, plainText, title, ui } from "@mateu-io/server";

@ui("/home")
@title("My app")
export class Home {
  @plainText() welcome = "Hello";
}

@ui("")
@app("My app")
export class Shell {
  @menuItem({ label: "Home", view: Home })
  home(): void {}
}
```

Or implement `getApp()` (`AppSupplier`) to build the shell in code. `@appContext(...)` selectors and
`appActions()` header buttons are supported; a selector's value comes from the browser
(`rq.appState`): check the user may use it.

## Wizards

`class X extends Wizard` — fields marked with their step; `stepTitle`, `stepApplies`,
`beforeStepNavigate`, `complete`. See `test/conformance/fixtures.ts` in `backend/typescript` for
working wizards.

## Also

Routes, YAML pages and REST source catalogues from `specsDirectory` / `MATEU_SPECS_DIR`, served like
the other servers. Fluent components (`Drawer`, `Dialog`, `Card`, `Text`, layouts) from a
`component()` method (`ComponentTreeSupplier`).

## Wizards: hooks, refusals and drafts

- `stepApplies(step)`: a step that does not apply is passed over, both ways.
- `beforeStepNavigate(from, to)` runs before every move. Nothing lets it happen. To refuse, answer
  `Message.error("No seats left")`: the screen stays as the user has it. Answer `this` to draw the wizard again with
  what you changed in it.
- A `Draftable` wizard (`saveDraft()`, `closeDraft()`, `resumeStep()`) adds **Save** and **Save and close** to every
  step and opens again where the user left it. A draft is not validated.
- `@toolbar` / `@button` methods of the wizard and a `Button` field of a step run on the step as it is. The rules on a step's fields (hidden, disabled, required) apply as in any form, and a required field that is hidden does not stop the step.
- A refusal, here or in any action, is a `Message` with the error variant, not an exception.

## Routes with parameters, and who is asking

`@ui("/orders/:orderId")` fills the field called `orderId` from the address. A query (`?page=2`) is not part of the route.

Inside a view, `currentRequest().identity` is the identity your authentication established (the `identity` option), or
`null`.
