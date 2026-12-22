---
title: App templates
description: Whole-application blueprints one level above page templates — the shell, the common modules and the typical screens of a kind of app, plus the backend contract they need. Copy one and grow it.
---

**Status:** 🧪 Experimental (3.5) · contract format `mateu.io/app-template/v1alpha1`

A [page template](/ux-patterns/page-templates/) answers "what does this *screen* look like?". An
**app template** answers the next question up: "what does this *kind of application* look like?".
It is a runnable application you copy and grow:

- **the shell** — the menu, the header with the notification bell, the ⌘K search over the data, the
  theme toggle and the user menu;
- **the common modules** every business app needs — users, roles and teams; settings with inherited
  levels; the audit log; notifications; a home dashboard;
- **the typical screens** of its kind of app, each one an existing page template filled with data;
- **a backend contract**, `app-template.yaml`: every resource, field, operation, action and view
  the screens need, machine-readable;
- **an in-memory backend** on invented sample data. The app runs standalone on it — or on *any*
  backend that implements the contract, in any language.

An app template adds no new UI primitives. Everything on screen is a page template you could build
yourself; the template is the assembly, the sample data and the contract.

## The catalogue

| Template | What it is | Port | Status |
|---|---|---|---|
| **Admin panel** (`app-templates/admin-panel`) | Administration of a SaaS or back-office: users, roles, teams, layered settings, the audit log, notifications, API keys, feature flags and the organization's admin area with its danger zone | 8660 | 🧪 3.5 |
| **Operations console** (`app-templates/operations-console`) | A control plane for anything that runs: resource catalogue, runs with timeline, logs and traces, incidents and alerts with retry and batch actions, a human-task inbox, metrics | 8661 | 🧪 3.5 |
| Developer portal, ERP back-office | later | | |

### Admin panel

![The admin panel's home on the Vaadin renderer: KPI cards, a sign-ins chart, members by team and the recent activity](/images/docs/app-templates/admin-panel/vaadin/home.png)

![The same home on the Redwood renderer, with the user menu and the search in the header](/images/docs/app-templates/admin-panel/redwood/home.png)

| Route | Screen | Page template |
|---|---|---|
| `home` | KPIs, charts, recent activity — every figure from the backend's `home` view | [Dashboard](/ux-patterns/dashboard/) |
| `access/users` | Users: search, status, suspend / reactivate the checked ones; *New* invites | [Smart filter and search](/ux-patterns/filters-and-listing/) |
| `access/roles`, `access/teams` | Roles and teams, edited in a drawer | [Create and edit](/ux-patterns/create-and-edit/) (drawer) |
| `keys` | API keys: create, revoke one or many; only the prefix is ever shown | Smart filter and search |
| `flags` | Feature flags: enable or disable many at once, rollout % | Smart filter and search |
| `settings` | Instance → organization → team → you; the lowest level that sets a value wins | Settings with inherited levels |
| `audit` | Every change and every refused attempt, newest first | [Smart search page](/ux-patterns/smart-search/) |
| `notifications` | The caller's notifications; the bell reads the same resource | [Notification inbox](/ux-patterns/notification-inbox/) |
| `organization` | General, plan, and the danger zone (export, transfer, close) | Admin area |

![Layered settings on Redwood: the level picker in the header, each row says where its value comes from](/images/docs/app-templates/admin-panel/redwood/settings.png)

### Operations console

A control plane for **anything that runs** — workflows, jobs, services, agents, connectors. Nothing
in it says *process* or *agent*: a console built on it renames the menu and the `kind` values.
EventConductor's and ai-baton's consoles are the two it was cut from.

![The operations console's home on the Vaadin renderer: what is running, waiting on people, open incidents and firing alerts, runs per hour and the latest incidents](/images/docs/app-templates/operations-console/vaadin/home.png)

| Route | Screen | Page template |
|---|---|---|
| `home` | Running now, waiting on people, open incidents, alerts firing; runs per hour; latest incidents | [Dashboard](/ux-patterns/dashboard/) |
| `runtime/runs` | Every run: status, resource, business key; retry or cancel the checked ones; *Retry all failed* as one bulk operation | [Smart search page](/ux-patterns/smart-search/) |
| `runtime/run/:id` | One run: its facts, then the contract's child resources as tabs — steps (timeline), logs, trace (spans as a waterfall), variables; Retry / Cancel | Item overview |
| `runtime/incidents` | Runs that need a decision: acknowledge, retry (and resolve), resolve with a note — one or many | Smart search page |
| `runtime/alerts`, `runtime/bulk` | Metric rules that fired; every action over many runs and how it went | Smart search page |
| `tasks` | The human-task inbox: assigned to me, the queue, done; claim, approve / reject, release — completing a task lets its run go on | Worklist |
| `catalogue/resources` | What can run, with its 24 h figures; pause and resume one or many | [Smart filter and search](/ux-patterns/filters-and-listing/) |
| `catalogue/schedules` | When each resource runs by itself; *Run now*, enable / disable | [Create and edit](/ux-patterns/create-and-edit/) (drawer) |
| `metrics` | The `metrics` view over a time window: runs, success rate, p95, by hour, by status, by resource | Dashboard |
| `admin/…`, `notifications` | The common modules: users, roles, teams, settings, audit log; notifications | as in the admin panel |

![A failed run on Redwood: its facts and the trace tab, spans indented under their parent with a bar on the run's time axis](/images/docs/app-templates/operations-console/redwood/run-detail.png)

![The task inbox on Vaadin: the queue on the left, the selected approval beside it with Approve, Reject and Release](/images/docs/app-templates/operations-console/vaadin/tasks.png)

A run's detail page lives at a route of its own, registered in code (`RouteEntrySupplier`) at
`runtime/run/:id` — not under the *Runs* entry's `runtime/runs`, which would claim it by prefix on a
renderer that loads content through the shell (Redwood). To add a console-specific tab (a process
diagram, the input document), subclass `RunDetail`, add a `@Tab` field and register the subclass at
that route.

## The backend contract

`app-template.yaml` sits next to the template. It is what the screens need from a backend — no
more. A template includes the common modules' fragments and adds its own resources:

```yaml
$schema: ../app-template.schema.json
apiVersion: mateu.io/app-template/v1alpha1
kind: AppTemplate
id: admin-panel
title: Admin panel
version: 0.1.0
include:
  - ../common/modules/identity.yaml
  - ../common/modules/settings.yaml
backend:
  basePath: /api
  binding: v1
  roles: [admin, operator, auditor, member]
  resources:
    - name: api-keys            # the URL segment
      entity: ApiKey            # the type name a generator uses
      key: id
      fields:
        id: {type: string, readOnly: true}
        name: {type: string, required: true, search: true, sort: true}
        status: {type: enum, values: [ACTIVE, REVOKED], readOnly: true, filter: true}
        expiresOn: {type: date, sort: true}
      operations: [list, get, create, delete]
      access: {roles: [admin]}
      actions:
        - name: revoke
          targets: [item, selection]   # one key, or the checked ones
          confirm: true
          audited: true
```

`targets` says where an action applies: `item` (a record's toolbar), `selection` (the checked rows
of a list) or `collection` (the list as a whole). Fields carry the flags the screens rely on —
`search` (free text), `filter`, `sort`, `readOnly`, `secret` (written, never read back). The full
format is the JSON Schema `app-templates/app-template.schema.json`; editors that read `$schema`
complete and check the file as you type.

### HTTP binding v1

One fixed mapping from the contract to HTTP, so a backend in any language knows exactly what to
answer:

| Contract | HTTP |
|---|---|
| list | `GET /{resource}?q=&page=0&size=20&sort=field,desc&{filter}=a,b&{field}_from=&{field}_to=` → `{"items": […], "total": n}` |
| get | `GET /{resource}/{key}` → the record, or 404 |
| create / update / delete | `POST /{resource}` → 201 · `PUT /{resource}/{key}` (409 when stale) · `DELETE /{resource}/{key}` → 204 |
| item action | `POST /{resource}/{key}/actions/{action}` `{"input": {…}}` → `{"message", "item"}` |
| selection action | `POST /{resource}/actions/{action}` `{"ids": […], "input": {…}}` → `{"succeeded": […], "failed": [{"id", "reason"}], "message"}` |
| child list | `GET /{resource}/{key}/{child}` → `{"items", "total"}` |
| view | `GET /views/{view}?params` → the view's shape |

Errors answer `{"message"}`; extra fields are ignored; the caller's `Authorization` header is
forwarded and the backend decides what that caller may see and do.

### Verify a backend

`ContractVerifier` holds any backend to the contract: every list, record, child list and view
answers its shape, unknown filters and free text are accepted, a missing key is a 404, and every
selection action takes an empty selection. With `--writes` it adds create → update → delete round
trips (never against production).

```bash
java io.mateu.apptemplates.common.contract.ContractVerifier \
  --contract app-template.yaml --base-url https://admin-backend.example.com/api
```

Each template's own test runs the same verifier — reads and writes — against its in-memory backend
served over HTTP, and checks that its Java records carry exactly the contract's fields. A change on
one side only fails the build. This is *verify, don't generate*: the contract is a lower bound on
what a backend must do, not a description of how.

## Start from a template

1. **Copy** `app-templates/common` and `app-templates/<template>` into your repository. Rename the
   Maven coordinates and the root package.
2. **Run it** — `mvn spring-boot:run` — and you have the whole app on invented data, Java screens at
   `/`, the YAML twin at `/yaml`, the sample backend at `/api`.
3. **Pick a renderer**: `-Dmateu.renderer=mateu-redwood` (run `clean` once: the index page is
   generated at compile time).
4. **Point it at your backend**, all at once — `app.backend.url=https://…/api` turns every port into
   an HTTP client of binding v1 — or one module at a time, by registering your own
   `ResourcePort<User>` (or any port) bean.
5. **Turn the demo user off** (`app.demo-user.enabled=false`) once your app authenticates: the user
   menu, the roles and the audit actor then come from the real principal.
6. **Grow it.** A new screen is a `@Menu` field on the shell plus a resource in the contract; a new
   field goes into the record and the contract (the test fails until both agree); a new setting is a
   definition on the backend — the settings screen is data-driven.

### The YAML twin

Each template also ships its screens authored in YAML (`src/main/resources/specs/ui/`, mounted at
`/yaml`), reading the same backend through relative REST sources — re-point them with an
`Environment` file for a real backend. It uses only existing YAML keys; what YAML cannot express yet
(a live dashboard reading a source, the data-driven settings table) stays in the Java reference and
is listed in the template's README.

## Twins: Modux

The contract is machine-readable so a generator can produce the backend side. Modux's twin
(`modux init --template admin-panel`, `--template operations-console`; not part of Mateu) reads `app-template.yaml` and generates a
service that implements binding v1 — and runs `ContractVerifier` in its CI to prove it.

## See also

- [Page templates](/ux-patterns/page-templates/) — the screens an app template is made of.
- [Choosing a page template](/ux-patterns/choosing-a-page-template/) — the decision guide, screen by screen.
- The design note: `design/app-templates.md` in the repository.
