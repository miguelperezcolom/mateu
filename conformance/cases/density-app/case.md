# density-app

**Pins (`AppShell.density` + `densityToggle`, a YAML case, wave 1 §1, 3.0.23):** the app-wide
density travels on the App as `"density": "compact"` (absent for the ordinary density, so a default
app's wire is unchanged) and the user's switch as `"densityToggle": true` (off unless the app turns
it on — decision D-1). `@App(density = COMPACT, densityToggle = true)` (Java),
`[App(Density = Density.Compact, DensityToggle = true)]` (.NET), `@app(density="compact",
density_toggle=True)` (Python) and `@app({ density: "compact", densityToggle: true })` (TypeScript)
put the same members there. Which density a renderer applies (the stored user choice vs the app's)
is pinned by `conformance/client/density.json`.
