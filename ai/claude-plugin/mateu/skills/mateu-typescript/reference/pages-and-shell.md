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
