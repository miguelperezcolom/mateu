---
title: "Mateu in hexagonal architecture"
---

Mateu is an inbound adapter. It sits in `infrastructure/in/ui`, translating user gestures into application use case calls — exactly where a REST API or a message consumer would sit.

:::tip[Worked example repo]
[`miguelperezcolom/hello-world`](https://github.com/miguelperezcolom/hello-world) is a runnable, step-by-step tutorial that builds exactly this architecture: a pure domain, application use cases and query services, and Mateu as the inbound adapter in `infrastructure/ui`. It uses **one branch per step** — `git checkout` a step and run it, or `git diff` two steps to see precisely what each one adds — from a first screen through a CRUD, dashboard, form layout and lookups, up to swapping the design system and rendering natively.
:::

This is the key idea:

> The UI is just another inbound adapter.

Everything else follows from it.

---

## Where Mateu fits

A typical hexagonal system looks like this:

```text
Application
  ├─ use cases
  ├─ ports / interfaces
  │   ├─ queries
  │   ├─ repositories
  │   └─ gateways

Domain
  ├─ aggregates
  ├─ entities
  ├─ value objects
  └─ domain services

Infrastructure
  ├─ in
  │   ├─ api          ← REST / gRPC
  │   ├─ async        ← event consumers
  │   └─ ui           ← Mateu
  └─ out
      ├─ persistence
      └─ gateways
```

Mateu lives in `in/ui`. It adapts user interaction into application use cases and query calls, using the same ports as the REST API. It does not introduce a new architectural layer.

```mermaid
flowchart LR
    Browser --> Mateu["Infrastructure · in · ui\n(Mateu)"]
    API["Infrastructure · in · api\n(REST / gRPC)"] --> App
    Async["Infrastructure · in · async\n(consumers)"] --> App
    Mateu --> App["Application\nuse cases · ports"]
    App --> Domain["Domain\naggregates · entities\nvalue objects"]
    App --> OutPorts["Infrastructure · out\npersistence · gateways"]
```

---

## Why this matters

In many systems, teams build REST APIs because the frontend needs them. With Mateu, that intermediate step is often unnecessary.

If the UI is an inbound adapter, it can call:
- application use cases
- query services
- repositories through ports
- gateways through ports

directly from the backend.

> If the UI is just another inbound adapter, you do not need to build an API only for your UI.

This removes duplicated contracts, duplicated models, and the glue code between them.

---

## What happens to the BFF

> A BFF is not really backend: it is the half of the frontend that has to live on the server.

That is why a *backend for frontend* is coupled to its screens: change a screen and the BFF changes with
it. With Mateu the coupling is still there, but there is only one half to write. The server half is the
`in/ui` adapter, which you write anyway, and the browser half is the renderer, which is generic and
knows nothing about your screens. There are no two halves to keep in step and no contract between them
to version screen by screen.

A BFF exists for three reasons:

- **To shape data for a screen.** It aggregates, trims and reshapes general-purpose APIs into what one
  screen needs.
- **To keep credentials off the browser.** Tokens, API keys and calls to internal services stay on the
  server.
- **To give the frontend a stable contract.** The frontend team and the backend teams agree on one API
  between them.

With Mateu you do not write that layer, because each of those jobs already has a place:

| BFF job | Where it goes with Mateu |
|---|---|
| Shaping data for a screen | The `in/ui` adapter. It calls use cases and query services and answers what the screen draws. The wire model is screen-shaped by construction, so there is no general API in between to adapt. |
| Keeping credentials off the browser | The host framework authenticates the user (see [Security](/java-user-manual/advanced/security/)). A REST source marked `proxy` is called from the server, with its `${secret.X}` values injected there, so neither the secret nor the internal call reaches the browser (see [Proxy mode](/concepts/data-sources/#proxy-mode)). |
| A stable frontend contract | Mateu's wire model. It is the same for every app and every renderer, versioned and pinned by a generated schema, so you never design one screen by screen. |

Three situations look like they still need a BFF:

- **A screen that combines data from several services.** Each service owns its UI module, and the shell
  composes them with `RemoteMenu` or a [`MicroFrontend`](/java-ui-definition/components/micro-frontend/).
  With `resolve = SERVER`, the host composes them on the server before answering. If the combination is
  real business logic, it belongs in a use case of a composition service, not in a BFF.
- **A UI authored in YAML or shipped as a static bundle.** Here the screens call a REST API through
  `sources.yaml`. That is the service's own API, the one other clients use too, and the proxied sources
  cover the credential job. The contract that API must satisfy is
  [derived from the UI](/java-user-manual/build/derived-openapi/), rather than written by hand for it.
- **A third-party API with an awkward shape.** Prefer an adapter behind a port in the service that owns
  the screen (an *out* adapter called by a query service). A REST source can select fields from a
  response, but it does not transform values, by design.

> The BFF was the UI adapter, written by hand. Here the UI adapter is the inbound adapter itself, so the
> extra layer has nothing left to do.

---

## CQRS fit

Mateu works naturally with CQRS. The write side uses DDD aggregates; the read side uses query services and DTOs.

### Write side

Buttons and column actions express intent. They call use cases, which delegate to aggregates:

```mermaid
flowchart TD
    UI["Button / ColumnAction"] --> UC["Application use case"]
    UC --> Agg["Aggregate"]
    Agg --> Repo["Repository"]
    Repo --> Events["Domain events"]
```

Business rules stay in the domain:
- value object when possible
- aggregate when the rule spans multiple fields
- domain service only when the logic exceeds one aggregate

### Read side

Listings and forms use query services and DTOs directly. No domain entities needed on the read path:

```mermaid
flowchart LR
    DB["Database / API / Elasticsearch"] --> QS["Query service"]
    QS --> DTO["DTO / projection"]
    DTO --> Row["UI Row record"]
    Row --> LD["ListingData"]
    LD --> UI["Mateu Grid"]
```

See [Query services and UI rows](/java-user-manual/real-world/query-services-and-ui-rows/) for the full pattern.

---

## UI rows are read models

:::note[Imports]
The samples leave out their `import` lines and compile with single-type imports. Some names exist
in two Mateu packages (the `@Menu` annotation and the `Menu` record, `@Button` and `Button`…), so
wildcard imports of both packages fail with "reference is ambiguous" — see
[Java imports](/reference/java-imports/).
:::

A listing row is a UI read model — a record designed for display, not persistence:

```java
public record ChangeRow(
        @Hidden String id,
        String page,
        String country,
        String language,
        Status status,
        ColumnAction action
) implements Identifiable {}
```

This is not a domain entity. It can contain formatted values, status badges, hidden ids, row actions, and derived fields. The domain entity never leaks into the UI.

---

## Actions call use cases

Action ids are a contract between the UI and the backend. The backend decides what happens:

```java
new ColumnAction("compare", "Compare")
```

```text
compare
  ↓
ComparePagesUseCase
  ↓
domain / query / workflow
```

This keeps all logic server-side. The frontend remains a thin renderer.

---

## Lookups use query services

Lookup fields on the read path also call query services:

```java
@Lookup(search = LabelOptionsSupplier.class, label = LabelLabelSupplier.class)
String labelId;
```

```text
LookupOptionsSupplier
        ↓
Query service
        ↓
DTOs
        ↓
Option
```

The ViewModel that uses `@Lookup` never sees the data source. See [Lookups backed by query services](/java-user-manual/real-world/lookups-backed-by-query-services/).

---

## Microservices

A good default boundary is one microservice per bounded context or subdomain — not one per technical component.

Each microservice can own:
- its domain model
- its database
- its use cases and query services
- its read models
- its Mateu UI module

Mateu then allows these UI modules to be composed into a distributed backoffice using `RemoteMenu`. See [Service-owned UI modules](/java-user-manual/real-world/service-owned-ui-modules/).

---

## Stateless UI

Mateu does not keep UI state on the server. Each request:

1. Instantiates the ViewModel
2. Hydrates it from the request payload
3. Executes the action
4. Returns the result

This fits naturally with ephemeral pods, horizontal scaling, and no sticky sessions.

---

## Database strategy

A common pattern:

```text
Write side
  → DDD aggregates → repositories → JPA / ORM

Read side
  → query services → JDBC / SQL / projections → DTOs / rows
```

For cross-service reads, use a read database populated by events from the relevant services.

---

## Events, outbox, and inbox

For reliable event-driven integration:
- use an outbox to publish events atomically with state changes
- use an inbox to prevent processing the same event twice

Mateu does not replace these patterns. It sits on top of them as an inbound UI adapter. Domain events flow through the normal infrastructure; Mateu only renders their effects.

---

## Value objects

A useful rule:

```text
Value Object
  → never null, always valid

Field
  → decides whether the value exists
```

The UI can expose optional fields. Once a value object is constructed, it must be valid. Validation at the boundary — not inside the aggregate.

---

## Mental model

```text
User
  ↓
Mateu UI adapter (infrastructure/in/ui)
  ↓
Application use cases / query services
  ↓
Domain / read models / gateways
```

Mateu is not a layer outside the architecture. It is part of it. This is why it works especially well for business UIs: it lets your backend architecture expose a UI directly, without a separate frontend application or a separate API layer built only to serve that frontend.

---

## Next

- [Service-owned UI modules](/java-user-manual/real-world/service-owned-ui-modules/) — how each microservice exposes and composes its UI
- [Query services and UI rows](/java-user-manual/real-world/query-services-and-ui-rows/) — the read-side pattern in detail
- [Security](/java-user-manual/advanced/security/) — JWT-based authorization as another inbound adapter concern
