# Mateu E2E Test Suite

End-to-end tests for Mateu applications, using [Playwright](https://playwright.dev/).

---

## Structure

```
e2e/
├── playwright.config.ts       # Playwright configuration (one project per app)
├── tests/
│   └── mvc-app1/              # Tests for mvc-app1
│       ├── simple-form.spec.ts  # HTML/routing tests
│       └── api.spec.ts          # Mateu REST API tests
└── sut/                       # Subject Under Test — the apps being tested
    ├── modules/
    │   └── sample1/           # Pure Java module: @UI class definitions
    └── apps/
        └── mvc-app1/          # Spring Boot MVC app, depends on sample1
```

### `sut/modules/` — UI definition modules

Plain Java modules that contain classes annotated with `@UI`. They have **no dependency on any
framework** (Spring, Quarkus, etc.) — only on `io.mateu:mateu-uidl`.

During build, the `mateu-annotation-processor-indexer` runs and writes a manifest file
`META-INF/mateu/ui-registrations` into the jar. This file lists every `@UI` class in the module
so that downstream apps can generate the necessary controllers without having access to the
source files.

### `sut/apps/` — Runnable applications

Spring Boot (or other framework) apps that pull in one or more UI modules as dependencies and
wire them into a runnable server. The annotation processor generates controllers at compile time
by reading the `META-INF/mateu/ui-registrations` index from the dependency jars.

---

## How the cross-module annotation processing works

This is the key non-obvious part of the setup.

### Problem

Java annotation processors only see source files of the module being compiled. If `@UI` classes
live in a separate module (`sample1`), the framework-specific AP (`mateu-annotation-processor-mvc`)
would normally never see them and generate nothing.

### Solution — two-step indexing

**Step 1 — index module** (`sample1/pom.xml`):

Add `mateu-annotation-processor-indexer` to both `<dependencies>` and `<annotationProcessorPaths>`:

```xml
<dependency>
    <groupId>io.mateu</groupId>
    <artifactId>mateu-annotation-processor-indexer</artifactId>
    <version>${mateu.version}</version>
    <scope>provided</scope>
</dependency>
```

```xml
<annotationProcessorPaths>
    <path>
        <groupId>org.projectlombok</groupId>
        <artifactId>lombok</artifactId>
        <version>1.18.40</version>
    </path>
    <path>
        <groupId>io.mateu</groupId>
        <artifactId>mateu-annotation-processor-indexer</artifactId>
        <version>${mateu.version}</version>
    </path>
</annotationProcessorPaths>
```

`MateuUIIndexerProcessor` runs during `sample1`'s compilation and writes
`META-INF/mateu/ui-registrations` into the jar with one entry per `@UI` class:

```
class=io.mateu.sample1.SimpleForm
simpleClassName=SimpleForm
path=
indexHtmlPath=/static/_index.html
...
---
class=io.mateu.sample1.MenuApp
simpleClassName=MenuApp
path=/app
...
```

**Step 2 — app module** (`mvc-app1/pom.xml`):

Add `sample1` **both** as a regular dependency AND inside `<annotationProcessorPaths>`:

```xml
<!-- Regular compile dependency -->
<dependency>
    <groupId>io.mateu.e2e</groupId>
    <artifactId>sample1</artifactId>
    <version>1.0.0-SNAPSHOT</version>
</dependency>
```

```xml
<annotationProcessorPaths>
    <path>...</path> <!-- lombok -->
    <path>
        <groupId>io.mateu</groupId>
        <artifactId>mateu-annotation-processor-mvc</artifactId>
        <version>${mateu.version}</version>
    </path>
    <!-- sample1 must also be on the AP classpath so the processor
         can read META-INF/mateu/ui-registrations from the jar -->
    <path>
        <groupId>io.mateu.e2e</groupId>
        <artifactId>sample1</artifactId>
        <version>1.0.0-SNAPSHOT</version>
    </path>
</annotationProcessorPaths>
```

`MateuIndexedUIProcessor` (declared with `@SupportedAnnotationTypes("*")`) fires on every
compilation even when there are no source-level `@UI` classes. In its final round it reads the
index from the classpath and generates the Spring MVC controllers
(`SimpleFormController`, `SimpleFormMateuController`, …).

---

## Prerequisites

- Java 21+
- Maven 3.9+
- Node.js 18+
- Mateu artifacts installed in local Maven repo (`0.0.1-MATEU`)

---

## Build & run

### 1. Build the UI definition module

```bash
cd sut/modules/sample1
mvn clean install
```

This compiles the `@UI` classes and produces a jar with `META-INF/mateu/ui-registrations`.

### 2. Start the app

```bash
cd sut/apps/mvc-app1
mvn spring-boot:run
```

At compile time Maven runs the annotation processor, which reads the index from `sample1.jar`
and generates the Spring MVC controllers. The app starts on **http://localhost:8080**.

Generated endpoints:

| URL | Description |
|-----|-------------|
| `GET /` | HTML shell for `SimpleForm` |
| `GET /app` | HTML shell for `MenuApp` |
| `GET /app/**` | SPA sub-routes — forwarded to `/app` by `SpaRedirectFilter` |
| `POST /mateu/v3/**` | Mateu API for `SimpleForm` |
| `POST /app/mateu/v3/**` | Mateu API for `MenuApp` |

### 3. Install Playwright (first time only)

```bash
cd e2e          # root of this folder
npm install
npx playwright install chromium
```

### 4. Run the tests

```bash
# app must already be running (step 2)
npm test
```

Other useful commands:

```bash
npm run test:headed    # open a real browser window
npm run test:ui        # Playwright interactive UI mode
npm run report         # open the last HTML report
```

### Journeys (`tests/journeys`, project `journeys`)

End-to-end user journeys that run on **mvc-app1 only** (the shared suite covers wire parity across
the five adapters; these cover what a user walks through: CRUD in a drawer, inline editing, the
optimistic-lock conflict, totals/grouping, drag to a drop zone, saved views, column chooser,
role-based access, YAML writes through the server with a secret). Their fixtures live in
`sut/apps/mvc-app1/src/main/java/io/mateu/sample1/app/journeys` and
`sut/apps/mvc-app1/src/main/resources/specs/ui/journeys*`. Test-only pieces of mvc-app1 they rely on:
`POST /j-reset` (puts the fixtures' data back to its seed), `CookieRolesPrincipalResolver` (the
caller's roles from the `mateu-e2e-roles` cookie) and `JourneySecrets`; `yaml-proxy.spec.ts` starts
its own upstream on `:19395`.

```bash
npx playwright test --project=journeys
MVC_APP1_URL=http://localhost:19350 npx playwright test --project=journeys   # mvc-app1 on another port
```

The web probes CI also runs against mvc-app1: `node slow-network-probe.mjs` and `node a11y-audit.mjs`
(both exit non-zero on a failed check; `BASE=` / `ROUTES=` override the target).

---

## Mateu REST API — quick reference

All endpoints accept and return JSON.

The endpoint is `POST /{baseUrl}/mateu/v3/sync/{route}` (the route in the path, `_no_route` when
empty; the route in the body decides).

### Load initial UI

```
POST /{baseUrl}/mateu/v3/sync/_no_route
{ "route": "", "actionId": "" }
```

Response shape (`UIIncrementDto`):

```json
{
  "commands": [{ "type": "SetWindowTitle", "data": "My App" }],
  "messages": [],
  "fragments": [{ "component": { "type": "ClientSide", "metadata": { ... } } }]
}
```

### Run a button action

```
POST /{baseUrl}/mateu/v3/sync/_no_route
{
  "route": "/",
  "actionId": "greet",
  "componentState": { "name": "World" }
}
```

Success response:

```json
{
  "messages": [{ "variant": "success", "text": "Hello World!" }],
  "fragments": []
}
```

### Notes

- `baseUrl` is `""` for the root UI (`@UI("")`) and `/app` for `@UI("/app")`.
- `actionId` corresponds to the method name annotated with `@Button`.
- `componentState` mirrors the field names of the `@UI` class.
- Validation errors are returned as messages with `"variant": "warning"` or `"error"`.

---

## Cross-renderer UX suite (`tests/ux/`)

One suite run against every web renderer: projects `ux-vaadin`, `ux-aura`, `ux-redwood`,
`ux-primer`, `ux-ui5`, `ux-slds`, each against mvc-app1 built with that renderer
(`mvn package -pl apps/mvc-app1 -Dmateu.renderer=<jar> -Dsut.build.dir=target-ux-<id>`; jars:
`mateu-vaadin`, `mateu-vaadin-aura`, `mateu-redwood`, `mateu-primer`, `mateu-ui5`, `mateu-slds`).
Design: `design/renderers/cross-renderer-ux-tests.md`.

- **Layer A** (`ux-catalogue.spec.ts`): every screen of `catalogue.ts` in light/dark × 1440/390 px
  must render, be readable (axe contrast), not scroll sideways, not cut a control or a label, not
  draw content on top of other content, keep phone targets ≥ 24 px and pass axe WCAG 2.2 AA.
- **Layer B** (`ux-tasks.spec.ts` + `tests/renderer/**`): user tasks by role + name only.
- **Named gaps** (`renderers.ts`): what a renderer cannot do yet is `fixme` with its reason.
- **Ratchet** (`baseline/<renderer>.json`): known findings; a new one fails, a fixed one must be
  removed. The baselines are those of the **Linux CI runners** (fonts change what fits): after a
  reviewed change, rebuild them from a CI run — download the job's artifact and run
  `node ux-baseline.mjs <artifact>/test-results/ux-findings`. `UX_BASELINE_WRITE=true` writes them
  from a local run (on macOS a few font-dependent findings differ).

```bash
# all six against local SUTs (one port each)
UX_VAADIN_URL=http://localhost:8770 UX_AURA_URL=http://localhost:8771 … npx playwright test --project ux-aura
```

## Adding a new UI module or app

1. Create a new Maven module under `sut/modules/` with the `mateu-annotation-processor-indexer` AP.
2. Define your `@UI` classes there and run `mvn install`.
3. Create (or update) a `sut/apps/` module that depends on the new module — add it to both
   `<dependencies>` and `<annotationProcessorPaths>`.
4. Add a new Playwright project entry in `playwright.config.ts` pointing to the app's port.
5. Add test files under `tests/<app-name>/`.
