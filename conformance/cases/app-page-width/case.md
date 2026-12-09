# app-page-width

**Pins (`AppShell.pageWidth`, a YAML case, 3.0.22):** the shell's app-wide page width travels on the
App as its wire name (`FULL_WIDTH` → `"pageWidth": "fullWidth"`). It is the width of every page
that declares none — declared page > app default > the renderer's inference — so the renderers need
it on the App, once, not on every page. `@App(pageWidth)` (Java), `[App(PageWidth)]` (.NET),
`@app(page_width=)` (Python) and `@app({ pageWidth })` (TypeScript) put the same member there.
