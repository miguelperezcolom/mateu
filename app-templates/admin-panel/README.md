# App template #1 — the admin panel

The administration of a SaaS or a back-office, as one runnable app: users, roles and teams, layered
settings, the audit log, notifications, API keys, feature flags and the organization's admin area —
behind a shell with a left menu, the notification bell, the ⌘K search over the data, the theme
toggle and the user menu. Every screen is an existing [page template](../../doc/src/content/docs/ux-patterns/page-templates.mdx)
filled with data; the backend it needs is declared in [`app-template.yaml`](app-template.yaml).

All the data is invented (the organization "Lumen Works", its people, keys and flags).

## Run it

```bash
# once: the framework from this repo (the template tracks master)
cd backend && mvn install -DskipTests -Djacoco.skip=true && cd ..
cd app-templates && mvn install -DskipTests && cd admin-panel

mvn spring-boot:run                                   # Vaadin renderer   → http://localhost:8660
mvn clean spring-boot:run -Dmateu.renderer=mateu-redwood   # Redwood renderer (clean: the index page is generated at compile time)
```

- `/` — the Java reference (the shell and every screen below).
- `/yaml` — the YAML twin: the same backend, the list-and-act screens authored as data.
- `/api` — the in-memory backend over binding v1 (try `curl localhost:8660/api/users?status=INVITED`).

## On your own backend

```bash
mvn spring-boot:run -Dapp.backend.url=https://admin-backend.example.com/api
```

Any backend that implements `app-template.yaml` (binding v1, design/app-templates.md §4.3) — in any
language — runs the template. Check yours first:

```bash
# ContractVerifier is a main class in app-template-common (no dependency beyond Jackson)
java io.mateu.apptemplates.common.contract.ContractVerifier \
  --contract app-template.yaml --base-url https://admin-backend.example.com/api
```

`--writes` adds the create → update → delete round trips (never against production). The template's
own test runs the same verifier, reads and writes, against the sample backend.

Turn the made-up signed-in user off (`app.demo-user.enabled=false`) as soon as your app authenticates
users: the user menu, the roles and the audit actor then come from the real principal.

## Screens

| Route | Screen | Page template | Contract |
|---|---|---|---|
| `home` | KPIs, sign-ins and members charts, recent activity | Dashboard | view `home` |
| `access/users` | Users: search, status, suspend / reactivate the checked ones, invite = New | Smart filter and search | `users` |
| `access/roles`, `access/teams` | Roles and teams, edited in a drawer | Create and edit (drawer) | `roles`, `teams` |
| `keys` | API keys: create, revoke one or many; only the prefix is ever shown | Smart filter and search | `api-keys` |
| `flags` | Feature flags: enable / disable many at once, rollout % | Smart filter and search | `feature-flags` |
| `settings` | Four levels (instance → organization → team → you), the lowest wins | Settings with inherited levels | `setting-scopes`, `settings` |
| `audit` | Every change and refused attempt, newest first (admins and auditors) | Smart search page | `audit-events` |
| `notifications` | The caller's notifications; the bell reads the same resource | Notification inbox | `notifications` |
| `organization` | General, plan, and the danger zone (export, transfer, close) | Admin area | `organizations` |

## The YAML twin

`src/main/resources/specs/ui/` mounts at `/yaml` and reads the same `/api`: the shell, users (list,
detail, suspend / reactivate / password reset), roles, teams, API keys (revoke), feature flags
(enable / disable), the audit log and notifications (mark as read). Only existing YAML keys are used.

Not in the twin yet, because YAML cannot express it today:

- **The live home dashboard.** A YAML chart or metric card carries its data; it cannot read a source
  (`/api/views/home`).
- **Layered settings.** A data-driven, inline-edited table whose rows come from a source and whose
  level comes from a context switcher has no YAML form yet.
- **The organization's admin area** is left to the Java reference in this first cut (the YAML
  gallery page `tpl-admin-area` shows the page template itself).
- **A checked row carries only its displayed columns**, so each listing with bulk actions shows the
  key (`Id`) as a column: the per-row action needs it.

## Renderer gaps found (3.5)

| Gap | Where | State |
|---|---|---|
| A `List<SomeEnum>` field in a listing row failed the whole listing (InaccessibleObjectException) | core `DataMapper` | **fixed in this PR** (+ test) |
| `MENU_ON_LEFT` on Vaadin draws neither the user menu nor the ⌘K search; Redwood draws both | Vaadin `appRenderer` left-menu branch | reported |
| A listing column shows a `@Lookup` field's raw id, not its label (a user's team, a key's owner) | core listing data | reported; those columns are hidden in lists |
| An `@InlineEditing` grid always offers Add row / delete / reorder; no fixed-rows option | both renderers | reported; the settings page reads a deleted row as «reset here» and ignores added rows |
| On Vaadin at 1440 px, a crud's toolbar (… New, Delete) overflows its column by a few pixels | Vaadin crud header | reported |
| An enum's humanized label reads `Eu` for `EU` | core enum labels | cosmetic, reported |
