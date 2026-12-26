---
title: "Why Mateu"
description: "The problem Mateu solves and what you gain from it."
---

Most business applications accumulate complexity that has nothing to do with the domain. The problem starts the moment the team splits into a backend and a frontend.

## The accidental complexity problem

A typical internal tool starts simple. Then the standard approach splits it:

```text
domain model          (Java)
  -> application layer (Java)
  -> REST API          (Java, OpenAPI)
  -> API client        (TypeScript)
  -> frontend model    (TypeScript)
  -> frontend validation (TypeScript / Zod)
  -> UI state          (React / Redux / Zustand)
  -> routing           (React Router / Next.js)
  -> component library (MUI / Tailwind)
```

Every layer has to be built, kept in sync, and maintained. A change to a field in the domain model triggers a cascade through all of them.

For a consumer product, that split is often worth it. For an order management screen, a role editor, or an internal control plane — it rarely is.

## What Mateu changes

Mateu keeps the definition in one place:

```text
one model    (YAML · visual editor · Java · C# · Python)
  -> Mateu wire model
  -> any renderer: browser, phone, IntelliJ
```

The model defines what the UI is. The renderer decides how it looks. The deployment — a backend in
any supported language, or a static bundle with none — decides where it runs. There is no separate
frontend application to build, deploy, or maintain.

The rest of this page uses the code path (Java) for its examples, because that is where most of the
duplication it describes lives; the same arguments hold for a UI authored in YAML over existing
APIs.

## Concrete benefits

### One model, not three

In a traditional stack, an `Order` entity typically lives in three places: the backend domain model, the API response DTO, and the frontend TypeScript model. A field added to the domain model has to be propagated to the DTO and then to the TypeScript type. Miss one step and the UI silently shows stale data.

With Mateu, the `Order` appears once. Adding a field to `OrderRow` adds it to the list. Adding it to `OrderEditor` adds it to the edit form. There is no propagation step.

### Fewer moving parts

A Mateu project is either a backend (Java, .NET or Python) with a Mateu dependency and a renderer, or a folder of YAML files built into a static bundle. A traditional equivalent adds a REST API layer, a frontend project with its own build tool, package manager, component library, and state management, plus a separate CI/CD pipeline and deployment target.

That operational difference compounds over time, especially where frontend expertise is limited or where the UI is not the primary product.

### Validation enforced once

:::note[Imports]
The samples leave out their `import` lines and compile with single-type imports. Some names exist
in two Mateu packages (the `@Menu` annotation and the `Menu` record, `@Button` and `Button`…), so
wildcard imports of both packages fail with "reference is ambiguous" — see
[Java imports](/reference/java-imports/).
:::

Bean Validation annotations on ViewModel fields are enforced in the browser (for user experience) and on the backend (for correctness). You write the constraint once. It applies in both places. No Zod schema. No frontend validation library. No risk of the frontend and backend disagreeing about what is valid.

```java
@NotEmpty
String name;

@DecimalMin("0.01")
BigDecimal price;
```

### Integration lives on the server

In a SPA — hand-written or interpreted from metadata, as in low-code page builders — the browser
is the integration point: each page knows which APIs it calls, holds a token for each of them,
and combines their responses client-side. The integration topology of the application lives in
the browser.

With Mateu the browser speaks exactly one protocol with exactly one endpoint. All the fan-out —
calls to APIs, use cases, repositories, aggregating three services for one screen — happens on
the server, in Java. That changes several things at once:

- **Credentials never reach the browser.** Downstream APIs are called with server credentials;
  the client holds one session. No token-per-API in the browser, no CORS surface per origin.
- **Contract breakage moves to compile time.** Screen-to-data wiring is typed Java calling
  typed use cases — it breaks in your CI, not at runtime in the user's browser.
- **The fan-out runs on the datacenter network.** The client gets one round-trip with the
  composed result instead of a waterfall of API calls over the public internet.
- **Governance in one place.** Auditing, caching, rate limiting and tracing apply where all the
  data access already flows — the server — instead of being scattered across pages.

### Stateless and horizontally scalable

Mateu does not store UI state between requests. No sticky sessions, no session replication, no server affinity in Kubernetes. The ViewModel is created per request and discarded after the response.

### Pluggable renderers

Mateu separates UI definition from rendering. The same ViewModel can be rendered by different design systems — Vaadin, Oracle Redwood — without rewriting any Java code. The definition is stable; the visual layer is pluggable.

### Architecture-friendly

Mateu works alongside DDD and hexagonal architecture, CQRS with separate read and write models, microservices with federated UIs, and event-driven systems. The ViewModel calls the same use cases, query services, and ports that a REST controller would call. See [Mateu and system architecture](/mateu-about/system-architecture) for the full picture.

## Design principles

**The model is the source of truth.** UI definitions live in your repository, next to the code or the APIs that power them — as classes or as YAML. There is no separate UI layer to keep in sync.

**Stateless interaction.** Mateu does not store UI state on the server between requests. This keeps the system horizontally scalable and compatible with modern deployment infrastructure.

**Adapters, not frameworks.** The UI is an inbound adapter — the same architectural concept as a REST controller. It calls the same application use cases, the same query services, the same ports.

**Integration lives on the server.** The browser speaks one protocol with one endpoint; every call to APIs, services and repositories happens server-side. The client is a terminal, not an integration point.

**The browser is untrusted.** Roles in the UI definition (`@EyesOnly`, `@ReadOnlyUnless`) choose what each person is shown. Mateu also refuses many of the requests that they don't allow, as one more barrier. The use case has to check what each person may do and return only what each person may see: [What Mateu secures and what your application secures](/deploy/who-secures-what/).

**Rendering is pluggable.** The UI definition is a protocol. Different renderers can consume the same definition and produce different visual results. Switching design systems does not require rewriting the definition.

## Who it is for

Teams building internal tools, admin panels, distributed backoffices, and enterprise workflow applications — where the UI is a projection of the backend model, not the product itself.

If your team is spending as much time on the frontend as on the domain logic for a tool that is ultimately CRUD-heavy, Mateu addresses that imbalance.

## What Mateu is not

Mateu is not for marketing websites, highly animated UIs, or products where the UI is the primary value. For those, a traditional frontend framework is the right tool.

## Next

- [How Mateu works](/mateu-about/how-mateu-works) — the mental model and building blocks
- [Comparison with traditional stacks](/mateu-about/comparison) — side-by-side contrast
- [Build a full backoffice in 10 minutes](/build-a-full-backoffice-in-10-minutes) — see it in practice
