# App templates

Whole-application blueprints, one altitude above [page templates](../doc/src/content/docs/ux-patterns/page-templates.mdx).
An app template is a runnable application you copy and grow. It contains:

- the **shell**: header with the notification bell, ⌘K search and user menu, plus the grouped
  navigation;
- the **common modules**: users and roles, layered settings, audit log, notifications and a home
  dashboard;
- the **typical screens** of its kind of application, each one a page template filled with data;
- a **backend contract**, `app-template.yaml`, which lists every resource, field, operation, action
  and view the screens need;
- an **in-memory backend** with invented sample data. The template runs standalone on it, or on any
  backend that implements the contract.

Design note: [`design/app-templates.md`](../design/app-templates.md).

## Catalogue

| # | Template | What it is | Port | Status |
|---|---|---|---|---|
| 1 | `admin-panel` | Administration of a SaaS or back-office: users, roles, teams, layered settings, audit, notifications, API keys, feature flags, the admin area | 8660 | 3.5 (in progress) |
| 2 | `operations-console` | Control plane: resource catalogue, runs with timeline, logs and traces, incidents and alerts with retry and batch actions, a human-task inbox, metrics | 8661 | 3.5 (in progress) |
| — | developer portal, ERP back-office | later | | |

## Layout

```
app-templates/
  app-template.schema.json   the JSON Schema of every app-template.yaml and module fragment
  common/modules/*.yaml      contract fragments of the common modules, included by every template
  common/                    the common modules' Java: ports, in-memory and HTTP adapters, REST binding, screens
  <template>/app-template.yaml
  <template>/                the runnable template (Java reference + YAML twin)
```

## The contract format, in brief

```yaml
$schema: ../app-template.schema.json
apiVersion: mateu.io/app-template/v1alpha1
kind: AppTemplate             # or AppTemplateModule for a fragment
id: admin-panel
version: 0.1.0
include: [../common/modules/identity.yaml]
backend:
  basePath: /api
  resources:
    - name: api-keys          # URL segment
      entity: ApiKey          # type name for generators
      key: id
      fields:
        id: {type: string, readOnly: true}
        name: {type: string, required: true, search: true}
        status: {type: enum, values: [ACTIVE, REVOKED], filter: true}
      operations: [list, get, create, delete]
      actions:
        - {name: revoke, targets: [item, selection], confirm: true}
  views:
    - name: home
      shape: {kpis: {type: array, items: {type: object, fields: {label: {type: string}, value: {type: string}}}}}
```

The HTTP binding is fixed by the format version (binding v1):

| Operation | Request | Answer |
|---|---|---|
| list | `GET /{resource}?q=&page=0&size=20&sort=field,desc&{filter}=a,b&{field}_from=&{field}_to=` | `{"items": [...], "total": n}` |
| get / create / update / delete | `GET`·`POST`·`PUT`·`DELETE /{resource}[/{key}]` | the item (`204` for delete) |
| item action | `POST /{resource}/{key}/actions/{action}` `{"input": {}}` | `{"message", "item"}` |
| selection action | `POST /{resource}/actions/{action}` `{"ids": [], "input": {}}` | `{"succeeded": [], "failed": [{"id", "reason"}], "message"}` |
| collection action | `POST /{resource}/actions/{action}` `{"input": {}}` | `{"message", ...}` |
| child list | `GET /{resource}/{key}/{child}` | `{"items": [...], "total": n}` |
| view | `GET /views/{view}?{params}` | the view's shape |

Every rule is in [§4 of the design note](../design/app-templates.md#4-the-contract-app-templateyaml),
including identity, errors, access and the conventions for extra fields.
