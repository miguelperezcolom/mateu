# App templates: whole-application blueprints

Status: **proposal for 3.5**, 2026-12-22. The owner approved the idea and the catalogue order the same
day. This note covers the scope, the contract format, how app templates relate to page templates,
the extension points and how Modux will consume them. The first two templates are the admin panel and
the operations console. Each gets its own PR after this one.

## 1. What an app template is

Mateu now has three altitudes of "start from something":

| Altitude | Unit | Example | Where |
|---|---|---|---|
| Component | one widget | `MetricCard`, `TaskQueue`, `Timeline` | `java-ui-definition/components/` |
| Page template | one screen with a fixed anatomy | Dashboard, Collection detail, Worklist, Settings with inherited levels | `ux-patterns/page-templates` |
| **App template** | **a whole application**: shell, common modules, typical screens, backend contract, sample backend | Admin panel, Operations console | `app-templates/` (new) |

An app template is a **blueprint you copy and grow**, not a library you configure. It answers the
question every new back-office asks in its first week: which menu, which header, where users and
roles live, where settings live, what goes on the home page, what the audit log looks like and how
notifications reach people. The template answers these questions the same way every time. Its
screens are page templates filled with the template's data, and its data is described by a contract.

Each app template has five parts:

1. **The shell**: the app header (title, logo, theme toggle, notification bell, ⌘K global search,
   user menu) and the navigation (grouped menu, home route).
2. **The common modules**, the same in every template:
   - users and roles (and teams/groups)
   - layered settings (instance → organization → team → user, the lowest level wins)
   - audit log
   - notifications (the header inbox plus a full page)
   - a home dashboard
3. **The typical screens** of that kind of application. For the admin panel these are API keys,
   feature flags and the admin area with its danger zone. For the operations console they are the
   resource catalogue, runs with timeline/logs/traces, incidents and alerts, bulk operations, the
   human-task inbox and metrics.
4. **The backend contract** (`app-template.yaml`): every resource, field, operation, action and
   view the screens need. It is machine-readable, and it is what a backend has to implement.
5. **A sample backend**: an in-memory implementation of the contract with invented data. The
   template runs standalone on it and is also served over HTTP, so a YAML UI or a contract check
   can use it.

### In scope for 3.5

1. **Admin panel**: a generic SaaS/back-office administration app.
2. **Operations console / control plane**: a resource catalogue, runtime monitoring with timeline,
   logs and traces, incidents and alerts with retry and batch actions, a human-task inbox and
   metrics. EventConductor's console and the ai-baton console will dogfood it. Their screens were
   inventoried for this note (§4.2), but the template is generic: it says *resource* and *run*,
   never *process definition* or *agent*.

**Later:** a developer portal and an ERP back-office. **Never:** a booking/PMS template. The owner
judged it too specific; vertical screens stay page templates and demos.

## 2. Layout in the repository

```
app-templates/
  README.md                       ← the catalogue + the contract format reference
  app-template.schema.json        ← JSON Schema of app-template.yaml (IDE completion, CI validation)
  pom.xml                         ← aggregator (part of demo/pom.xml, so CI compiles it with every demo)
  common/                         ← the common modules, shared by every template
    modules/*.yaml                ←   their contract fragments (identity, settings, audit, notifications, home)
    src/main/java/…               ←   contract model + loader + verifier, backend ports, in-memory and
                                      HTTP adapters, the REST binding, and the common screens
  admin-panel/
    app-template.yaml             ← the contract (includes ../common/modules/*.yaml)
    src/main/java/…               ← the Java reference UI + its in-memory data
    src/main/resources/specs/ui/  ← the YAML twin, mounted at /yaml
  operations-console/
    app-template.yaml
    …
```

Every template is a runnable Spring Boot module. It follows the demo conventions: its own port
(admin panel 8660, operations console 8661), `mateu.version` 0.0.1-MATEU because it tracks master,
`-Dmateu.renderer=mateu-redwood` to switch renderer, a README, and `mvn spring-boot:run` to start it.
`common` is a plain jar. Its screens carry no `@UI`: they are plain view-model classes the template's
shell mounts as `@Menu` fields (`@Menu Users users`), so no annotation-processor federation is needed
— the template's own processor sees the shell, and the shell names the screens. The contract files
travel on the classpath (`contract/app-template.yaml` + `common/modules/*.yaml`), copied there by the
template's build.

**Why a shared `common` module rather than one self-contained module per template:** the common
modules are about half of each template. Two copies would drift, and the contract fragments must stay
identical so that Modux can generate them once. The cost is that "start from a template" copies two
folders, not one (§6).

## 3. How app templates relate to page templates

An app template **adds no new UI primitives**. Every screen fills an existing page template, or is
the composed form of a page template whose PR is pending (marked ⏳ below). When those PRs land, the
screen switches to the merged piece with no change to the contract.

| Screen | Page template | Mateu piece |
|---|---|---|
| Home | Dashboard | `Dashboard` (scoreboard + panels) |
| Users, Teams, API keys, Feature flags | Smart filter and search + Create & edit | `AutoCrud<T>` over a contract-backed `CrudStore`; row and bulk actions via `@ListToolbarButton` / `@ViewToolbarButton` |
| Roles | Create & edit, drawer | `AutoCrud<T>` + `editInDrawer()` |
| Settings | Settings with inherited levels ⏳ #1615 | `RecordSwitcherSupplier` + `DescriptionSupplier` + `ReadOnlySupplier` + `@FieldAction` Override/Reset |
| Admin area | Admin area ⏳ #1615 | `@Section`s + `@Toc`, danger zone of confirmed `color(error)` buttons |
| Audit log | Smart search page | `SmartSearchPage<Filters, Row>` (read-only) |
| Notifications | Notification inbox + listing | `NotificationsSupplier` on the shell + a listing page |
| Resource catalogue | Smart filter and search → Item overview | `AutoCrud<T>` + a record page with tabs |
| Runs | Search → results → row actions ⏳ #1613 | `AutoCrud<T>` with status columns, row/bulk/"all matching" actions |
| Run detail | Record page ⏳ #1613 / Item overview | tabs: Timeline (`Timeline`), Logs (grid), Trace (`Gantt` spans), Variables, Audit |
| Incidents and alerts | Smart filter and search | `AutoCrud<T>` with Retry / Resolve, single and bulk |
| Bulk operations | Create & edit + progress | `AutoCrud<T>` with `Meter`/progress columns |
| Task inbox | Worklist / inbox ⏳ #1619 | `TaskQueue` + `SplitLayout` (claim / complete / release) |
| Metrics | Dashboard | `Dashboard` with charts and per-resource grids |

Page templates stay the **unit of UX review**: each one is reviewed on its own, once, on every
renderer. App templates are the **unit of composition**. They decide which page templates an
application of a given kind needs and how they connect: menu, home, drill-downs, deep links and the
shared header.

## 4. The contract: `app-template.yaml`

### 4.1 Format

The contract is the backend half of the template. It is YAML and validated by
`app-templates/app-template.schema.json`. It is written by hand next to the template, and a test keeps
the Java template and the contract in step (§4.5).

```yaml
$schema: ../app-template.schema.json
apiVersion: mateu.io/app-template/v1alpha1
kind: AppTemplate
id: admin-panel
title: Admin panel
version: 0.1.0
summary: Users, roles, teams, layered settings, audit, notifications, API keys and feature flags.

include:                      # contract fragments, resolved relative to this file
  - ../common/modules/identity.yaml
  - ../common/modules/settings.yaml
  - ../common/modules/audit.yaml
  - ../common/modules/notifications.yaml
  - ../common/modules/home.yaml

shell:                        # what the UI declares — informative for generators
  variant: MENU_ON_LEFT
  header: [notifications, globalSearch, userMenu, themeToggle]
  menu:
    - {label: Home, route: home}
    - {label: Access, items: [{label: Users, route: users}, {label: Roles, route: roles}]}

backend:
  basePath: /api              # where the HTTP binding (§4.3) is rooted
  roles: [admin, auditor, member]

  resources:
    - name: api-keys          # the collection: a URL segment, kebab-case, plural
      entity: ApiKey          # the type name a generator uses
      title: API keys
      key: id
      fields:
        id:        {type: string, readOnly: true}
        name:      {type: string, required: true, search: true}
        owner:     {type: ref, ref: users, filter: true}
        scopes:    {type: array, items: {type: enum, values: [read, write, admin]}}
        status:    {type: enum, values: [ACTIVE, REVOKED], filter: true}
        createdAt: {type: datetime, readOnly: true, sort: true}
        lastUsedAt: {type: datetime, readOnly: true}
      operations: [list, get, create, delete]
      access: {roles: [admin]}
      actions:
        - name: revoke
          targets: [item, selection]   # item = one record, selection = the checked rows, collection = no rows
          label: Revoke
          confirm: true
          audited: true
          input:
            reason: {type: string}

  views:                      # read-only computed answers (dashboards, metrics, summaries)
    - name: home
      params:
        range: {type: enum, values: [7d, 30d], default: 7d}
      shape:
        kpis:   {type: array, items: {type: object, fields: {id: {type: string}, label: {type: string}, value: {type: string}, trend: {type: enum, values: [up, down, neutral]}}}}
```

The vocabulary is kept small on purpose:

- **Field types:** `string`, `text`, `email`, `url`, `integer`, `number`, `money`, `boolean`, `date`,
  `datetime`, `duration` (ISO-8601), `enum` (`values`), `ref` (`ref: <resource>`; the key travels,
  plus an optional `<field>Label`), `array` (`items`), `object` (`fields`), `json` (opaque).
- **Field flags:** `required`, `readOnly`, `search` (matched by the free-text `q`), `filter`
  (accepted as a query parameter), `sort` (accepted in `sort`), `secret` (never returned, only
  written), `label`, `description`.
- **Operations:** `list`, `get`, `create`, `update`, `delete`.
- **Actions:** `name`, `targets: [item | selection | collection]` (not `on:`, which YAML 1.1 reads as a boolean), `label`, `confirm`, `input` (fields),
  `audited`, `access`.
- **Children:** read-only sub-collections of a record, such as a run's `steps`, `logs` or `spans`, or
  an incident's `affected-runs`.
- **Params:** query parameters the resource always needs, such as the settings' `level`.
- **Views:** read-only answers with a `shape` and optional `params`.
- **Access:** `access: {roles: [...]}` on a resource, an operation (`operationAccess`) or an action.
  The UI hides or disables what the caller lacks. **The backend must enforce it**: UI checks are
  cosmetic.

Nothing in the contract is Java. A field has the same type in the Java records, in the YAML twin's
columns and in what Modux generates.

### 4.2 Why these resources: what the two consumers need

The operations console was cut from the two consoles that will use it.

EventConductor's console offers processes with timeline/messages/errors/variables, incidents grouped
by failure, batch operations, definitions, schedules, event triggers, analytics and a human-task inbox.

The ai-baton control plane offers catalogue CRUDs for agents, models, MCP servers and routes, a live
activity monitor with human-in-the-loop answers, and workflow executions with traces.

Both consoles share eight generic concepts, and the template's resources are exactly those:

| Generic resource | EventConductor | ai-baton |
|---|---|---|
| `resources` (catalogue: kind, version, status, enable/disable/pause) | definitions, task contracts | agents, models, MCP servers, routes |
| `runs` (+ children `steps`, `logs`, `spans`, `variables`) with cancel/retry/pause/resume/restart, also bulk and "all matching" | processes | activity tasks, agent executions |
| `incidents` (grouped failures, retry all, resolve with a note) | incidents | uncertain tool calls (resolve with evidence) |
| `alerts` (rule, severity, firing/acknowledged/resolved) | — (gap today) | budgets over limit |
| `bulk-operations` (type, filter, progress, succeeded/failed) | batch operations | — |
| `tasks` (human tasks: claim, complete, release) | forms tasks | tasks needing input |
| `schedules` (cron/event, next fire, pause/resume) | schedules, event triggers | flow triggers |
| `metrics` view (KPIs, series by status and by resource, per-resource table) | analytics | usage and cost |

Nothing in the template says *process*, *definition*, *agent* or *workflow*. A console adapts the
template's labels and `kind` values instead.

### 4.3 The HTTP binding, version 1

The binding is fixed by the format version, not declared per resource. That keeps contracts short,
lets one generic HTTP client serve every template, and lets a generator emit the same controllers
every time. Every path is under `backend.basePath`.

| Operation | Request | Answer |
|---|---|---|
| list | `GET /{resource}?q=&page=0&size=20&sort=field,desc&{filter}=v1,v2&{field}_from=&{field}_to=` | `200 {"items": [...], "total": n}` |
| get | `GET /{resource}/{key}` | `200 item` · `404` |
| create | `POST /{resource}` body item | `201 item` |
| update | `PUT /{resource}/{key}` body item | `200 item` · `409` on a stale `version` |
| delete | `DELETE /{resource}/{key}` | `204` |
| item action | `POST /{resource}/{key}/actions/{action}` body `{"input": {...}}` | `200 {"message": "...", "item": {...}}` |
| selection action | `POST /{resource}/actions/{action}` body `{"ids": [...], "input": {...}}` | `200 {"succeeded": [...], "failed": [{"id": "...", "reason": "..."}], "message": "..."}` |
| collection action | `POST /{resource}/actions/{action}` body `{"input": {...}}` (no `ids`) | `200 {"message": "...", ...}` |
| child list | `GET /{resource}/{key}/{child}?page=&size=` | `200 {"items": [...], "total": n}` |
| view | `GET /views/{view}?{params}` | `200 object` with the view's `shape` |

Conventions:

- `page` starts at 0. A multi-valued filter is comma-separated. Ranges use the `_from` and `_to`
  suffixes, as the Star Wars and museum services already do.
- An unknown filter or a blank value is ignored.
- Errors answer `4xx`/`5xx` with `{"message": "..."}`. The UI shows the message as it is, so it
  must be written for people.
- Selection actions report each record. A partial success is a `200` with a `failed` list, which is
  what a bulk retry needs.
- A backend **may return extra fields**. The UI reads only the fields the contract names.
- **Identity:** the backend authenticates the caller as it would for any other client. The Java
  HTTP adapter forwards the request's `Authorization` header, and the YAML twin's sources run in the
  browser with the user's token. Per-user resources (notifications, "my" tasks) are scoped to the
  caller by the backend, never by a parameter.

### 4.4 Three ways a template finds its data

```
                       ┌── in-memory backend (default; invented sample data)
Java UI ─ ResourcePort ┤
                       └── HTTP adapter ──▶ any backend that implements the binding
                                            (app.backend.url=https://…)

YAML twin ─ REST sources ─▶ ${backend}/api/… — the in-memory backend served over HTTP by the
                            template itself, or a real one via an Environment overlay
```

- **`ResourcePort<T>`** is the Java mirror of one contract resource: `list(Query)`, `get`,
  `create`, `update`, `delete`, `act(key, action, input)`, `actOnSelection(ids, action, input)`,
  `actOnCollection(action, input)` and `children(key, child, page)`. `ViewPort` answers views. One
  generic `PortCrudStore<T>` turns any port into the `CrudStore` that `AutoCrud` needs.
- **In-memory** (`InMemoryResource<T>`): it is seeded with invented data, actions are lambdas, and
  each change appends an audit entry.
- **HTTP** (`HttpResource<T>`): one generic client for binding v1. Templates do not write HTTP code
  per resource.
- **REST server** (`ContractRestController`): it serves the in-memory ports with binding v1 under
  `/api`. That way the YAML twin runs standalone, the verifier has a reference to pass, and a Java
  template in HTTP mode can point at itself as a smoke test.

The ports are Spring beans. Replacing one bean, say `users`, with an adapter over your own user
service is the smallest way to "run on a real backend". You don't need to implement the whole HTTP
binding for that.

### 4.5 Verification, not generation

This follows `framework-design-backlog.md` §11.3: the strong form of a derived API contract is a
**test**, not generated code. Every template ships `ContractVerifier`. It walks `app-template.yaml`
against a base URL: every list answers the envelope with the named fields, every get/create/update/
delete and every action answers its shape, and every view answers its shape.

- In the template's own tests it runs against the in-memory backend served over HTTP. A contract
  change that the sample backend doesn't follow fails CI, and so does the reverse.
- A second test checks that each Java record the UI reads carries exactly the fields the contract
  names. The UI and the contract can't drift apart.
- Anyone can run it against their own backend: `ContractVerifier --contract app-template.yaml
  --base-url https://my-backend/api`. Modux's twin runs it in its CI (§7).

The contract is a **lower bound**, as backlog §11.4 says. It says what the UI needs. It does not say
how the backend enforces business rules, which errors it raises or how it scales.

## 5. Extension points

A template is copied, so anything can be changed. These are the seams that keep a change small and
keep the template upgradeable:

| To… | Do this |
|---|---|
| Point a module at your own system | Register your own `ResourcePort<User>` (or any port) bean. The screens and the contract don't change |
| Use a remote backend for everything | `app.backend.url=…`: every port becomes `HttpResource` |
| Add a screen | Add a `@Menu` field to the shell, then a resource to `app-template.yaml` (the verifier and the twin test tell you what is missing) |
| Add a field to a screen | Add it to the record and to the contract. The record-vs-contract test fails until both agree |
| Add a setting | Add its definition to the backend (`InMemorySettings.Definition` in the sample). The settings screen and the contract are data-driven: a setting is a row, not a field |
| Add an action to a resource | Declare it in the contract (`actions:`) and add a `@ViewToolbarButton`/`@ListToolbarButton` method that calls `port.act(...)` |
| Rename things for your domain | Labels live in the UI (`@Label`, `@Title`) and the contract's `title`. Resource names are URL segments: keep them, or rename them in both places |
| Change the shell | Edit the shell class: `@App` variant, accent colour, logo, which header widgets are on |
| Restrict screens | `@EyesOnly` / YAML `access:` on screens, `access:` in the contract (enforced by the backend) |
| Theme it | The renderer jar (`-Dmateu.renderer=…`) and `@App(accentColor)`. Templates never override a design system's look |

Templates never subclass Mateu internals. A screen that needs something new waits for (or adds) a
page template.

## 6. "Start from a template": the how-to in one paragraph

Copy `app-templates/common` and `app-templates/<template>` into your repository, rename the Maven
coordinates and the root package, and run `mvn spring-boot:run`. You get the whole app on invented
data. Then replace the ports one by one with your adapters, or set `app.backend.url` to a backend
that passes `ContractVerifier`. The generators (`starters/generator`, the IDE wizards, the CLI's
`--template`) can offer app templates later as one more entry in the template gallery of #1158. That
is out of scope here.

## 7. How Modux will consume a template (the twin, not built here)

`modux init --template admin-panel` will:

1. Read `app-template.yaml` and resolve its `include:` fragments. The schema is the parser's
   contract.
2. Map each **resource** to an aggregate:
   - fields → value objects (`enum` → enum, `ref` → the target's id type, `secret` → write-only)
   - `key` → the aggregate id
   - `operations` → create/update/delete use cases and a query service with `q`, filters, sort and
     paging
3. Map each **action** to a command use case: `item` → one aggregate; `selection` → a loop with a
   per-id report; `collection` → a service-level command. `audited: true` → an audit event.
4. Map each **child** to a read model owned by the aggregate.
5. Map each **view** to a query, or a projection when it aggregates.
6. Map **access** to Modux RBAC roles, enforced in the generated use cases.
7. Generate the **REST adapter** for binding v1 (§4.3) and run `ContractVerifier` against it in the
   generated CI. A generated backend that doesn't pass is a Modux bug.
8. Wire the **UI**: depend on the template's UI, or copy it, in HTTP mode against the generated
   service. Alternatively, generate Java `ResourcePort` adapters over the generated use cases for a
   single-JVM app.

Hand-written business logic stays outside the generated files (backlog §11.2), so regenerating after
a contract change is cheap. The contract's `version` lets Modux tell a template upgrade apart from a
local edit.

## 8. Parity

The parity policy for composed page templates applies (#1613–#1620): **Java is the reference**, and
the **same screens in YAML** cover the other backends. The YAML twin uses only existing YAML keys:
`type: AppShell`, `Listing` with REST sources, `Form` with `restAction`, the `Dashboard` landing
template. That is why every server (Java, .NET, Python, TypeScript) serves it unchanged. It reads the
contract's HTTP binding directly, so it is also the proof that a non-Java backend can run the
template.

The Java UI is not mirrored in C#, Python or TypeScript code. App templates are blueprints, not
framework surface, so they add nothing to `reference/parity.md`. Any gap the YAML twin hits (a
screen it cannot express) is listed in the template's README and in the backlog, not worked around.

## 9. Stability

The format starts as `apiVersion: mateu.io/app-template/v1alpha1` and is **experimental in 3.5**.
Fields may be added freely. Renaming or removing a field, or changing binding v1, needs a new
`apiVersion`, a note in the CHANGELOG and a Modux twin bump. The templates' Java code is sample code
and carries no binary-compatibility promise.

## 10. Open questions

- **Publishing `common` as a Maven artifact** (`io.mateu:mateu-app-template-common`) would let a
  copied template upgrade its common modules by bumping a version. The cost is another published
  artifact. The proposal: decide after the Modux twin exists and we can see which way people consume
  templates.
- **Live updates.** The runs and incidents screens poll on a trigger today. The live component (3.3,
  server-pushed) would make them push-based. That is a follow-up once it is GA.
- **Diagrams with a runtime overlay** (EventConductor's process graph) are console-specific. The
  template leaves no generic diagram: a console subclasses `RunDetail`, adds a `@Tab` field and
  registers the subclass at the run's route (`runtime/run/:id`).
