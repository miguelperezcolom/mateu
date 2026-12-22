# App template #2 — the operations console

A control plane for **anything that runs** — workflows, jobs, services, agents, connectors — as one
runnable app: a resource catalogue with its schedules; runs with their steps, logs, trace and
variables; incidents and alerts with retry and batch actions; a human-task inbox; metrics; and the
common modules (users, roles, teams, layered settings, audit log, notifications). Every screen is an
existing [page template](../../doc/src/content/docs/ux-patterns/page-templates.mdx) filled with data;
the backend it needs is declared in [`app-template.yaml`](app-template.yaml).

It is generic on purpose: nothing in it says *process*, *definition* or *agent*. It was cut from the
two consoles that will use it (EventConductor's and ai-baton's, design/app-templates.md §4.2); a
console built on it renames the menu and the resources' `kind` values.

All the data is invented (the company "Lumen Works", its order, billing and support workloads, the
customers named in its runs).

## Run it

```bash
# once: the framework from this repo (the template tracks master)
cd backend && mvn install -DskipTests -Djacoco.skip=true && cd ..
cd app-templates && mvn install -DskipTests && cd operations-console

mvn spring-boot:run                                        # Vaadin renderer  → http://localhost:8661
mvn clean spring-boot:run -Dmateu.renderer=mateu-redwood   # Redwood renderer (clean: the index page is generated at compile time)
```

- `/` — the Java reference (the shell and every screen below).
- `/yaml` — the YAML twin: the same backend, the lists and the run page authored as data.
- `/api` — the in-memory backend over binding v1 (try `curl 'localhost:8661/api/runs?status=FAILED'`
  or `curl localhost:8661/api/runs/r-1001/spans`).

The sample data is generated deterministically at start-up around the current time: about forty runs
over the last 24 hours, a few running, queued and waiting on an approval; an incident per failed
run; four alerts; four tasks; four schedules.

## On your own backend

```bash
mvn spring-boot:run -Dapp.backend.url=https://control-plane.example.com/api
```

Check the backend first — reads, then (never against production) writes:

```bash
java io.mateu.apptemplates.common.contract.ContractVerifier \
  --contract app-template.yaml --base-url https://control-plane.example.com/api [--writes]
```

The template's own test runs the verifier (reads and writes, 80+ checks) against the sample backend,
checks the Java records — the run's children included — against the contract field for field, and
walks an operator's journeys through the HTTP client: retry from an incident, retry all failed, a
running run refused per row, claim and approve a task so the waiting run goes on.

## Screens

| Route | Screen | Page template | Contract |
|---|---|---|---|
| `home` | Running now, waiting on people, open incidents, alerts firing; runs per hour; failure rate by resource; latest incidents | Dashboard | view `home` |
| `runtime/runs` | Every run; retry / cancel the checked ones; *Retry all failed* (one bulk operation) | Smart search page | `runs` |
| `runtime/run/:id` | The run's facts; tabs Steps (timeline), Logs, Trace (spans indented, a bar on the run's time axis), Variables; Retry / Cancel | Item overview | `runs` + children |
| `runtime/incidents` | Acknowledge, retry (resolves), resolve with a note — one or many; a row opens its run | Smart search page | `incidents` |
| `runtime/alerts` | Acknowledge, resolve | Smart search page | `alerts` |
| `runtime/bulk` | Every action over many runs: who, when, how many succeeded | Smart search page | `bulk-operations` |
| `tasks` | Assigned to me / the queue / done; claim, approve, reject, done, release | Worklist | `tasks` (`scope` param) |
| `catalogue/resources` | What can run, 24 h figures; pause / resume one or many | Smart filter and search | `resources` |
| `catalogue/schedules` | Cron, time zone, next run; *Run now*, enable / disable | Create and edit (drawer) | `schedules` |
| `metrics` | Runs, success rate, p95 duration; by hour, by status, by resource | Dashboard | view `metrics` |
| `admin/users`, `roles`, `teams`, `settings`, `audit` | The common modules (admins and auditors) | as in the admin panel | common fragments |
| `notifications` | The caller's notifications | Notification inbox | `notifications` |

**The run's route.** `RunDetail` is registered in code (`RunRoutes`, a `RouteEntrySupplier`) at
`runtime/run/:id`, *not* `runtime/runs/:id`: under the *Runs* entry's route, the shell's menu claims
the path by prefix on a renderer that loads content through the shell (Redwood) and answers the
list. To add a console-specific tab (a process diagram, the input document), subclass `RunDetail`,
add a `@Tab` field and register the subclass at that route.

## The YAML twin

`src/main/resources/specs/ui/` mounts at `/yaml` and reads the same `/api`: the shell, runs (retry,
cancel, retry all failed), a run's page (facts and its steps from the `steps` child resource,
retry / cancel), incidents, alerts, tasks (scope filter; claim, approve, reject, release), resources
(pause / resume) and schedules (run now, enable / disable). Only existing YAML keys are used.

Not in the twin yet, because YAML cannot express it today:

- **Home and metrics.** A YAML chart or metric card carries its data; it cannot read a source
  (`/api/views/home`, `/api/views/metrics`).
- **The task inbox as a worklist.** The twin shows tasks as a list with bulk actions; a `TaskQueue`
  beside the selected task needs server-side selection state.
- **The run's logs, trace and variables tabs.** The twin shows the steps; tabs that each read a
  child source are not tried in this first cut.
- **A checked row carries only its displayed columns**, so every listing with bulk actions shows the
  key (`Id`) as a column.
- **Read-only dates in a YAML form show the ISO value** (`2026-12-21T22:58:41`), not a formatted date.

## Renderer gaps found (3.5)

| Gap | Where | State |
|---|---|---|
| A route registered with path parameters under a menu entry's route (`runtime/runs/:id` under `runtime/runs`) answers the menu entry's page when the shell sends the content load naming itself (Redwood); without the shell's type (Vaadin) it answers the record page | core `ActionInstanceCreator.instantiateWithKnownType` → `AppMenuResolver` prefix match | reported; the template avoids it with `runtime/run/:id`. A first fix (route first when the registered entry has parameters) broke CRUD sub-routes and embedded mediators, so it needs a narrower rule |
| No waterfall / Gantt component for spans: the trace is a grid with a text bar | component catalogue | reported; text bar meanwhile |
| A `@Status` field on a read-only form renders as plain text, without the badge it has in a list | both renderers | reported |
| `MetricTrend` has no «higher is worse» polarity: `up` paints more incidents green | core `MetricTrend` | reported; the console's trends stay `neutral` |
| A doughnut's slices take the palette's colours in order, so *Succeeded* can be yellow and *Failed* teal; a chart series has no per-value colour | `Chart` / `ChartSpec` | reported |
| Redwood's `SplitLayout` stacks the worklist above the selected task instead of beside it | Redwood split layout | reported |
| `MENU_ON_LEFT` on Vaadin draws neither the user menu nor the ⌘K search; Redwood draws both | Vaadin `appRenderer` | reported (as in the admin panel) |
