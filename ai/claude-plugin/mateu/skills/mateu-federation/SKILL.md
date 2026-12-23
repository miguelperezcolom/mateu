---
name: mateu-federation
description: Wire a federated Mateu setup end to end — a shell app that aggregates several @UI modules by Maven (build-time, one deployment) or independent services by RemoteMenu over HTTP (runtime, true microservices). Use when building an app shell, microfrontends, service-owned UI modules, embedding a remote UI in a page, or composing several Mateu backends. Triggers on shell, @Menu, RemoteMenu, MicroFrontend, microfrontend, service-owned UI, compose backends.
---

# Federating Mateu apps

Same UI model, two ways to compose it. Pick by team/deploy boundaries.

| | Build-time (Maven) | Runtime (RemoteMenu) |
|---|---|---|
| Deploy | one jar | independent services |
| Coupling | compile-time (classpath) | runtime (HTTP) |
| New screen visible | rebuild + redeploy the app | immediately, no shell redeploy |
| Best for | cohesive modules, one team | true microservices, many teams |

## The shell

An app root is a `@UI("")` class; `@Menu` fields are the navigation.

```java
@UI("")
@Title("Operations Console")
public class Shell {
    @Menu Products products;                                // local ViewModel
    @Menu String reports = "/reports";                      // a route string
    @Menu RouteLink docs = new RouteLink("/docs", "Docs");  // labelled route
    @Menu Settings settings;                                // nested @Menu → submenu
    @Menu AdminPanel admin;                                 // its class carries @EyesOnly(roles = "admin")
}
```

A role on a menu entry only hides the entry, and one on the shell class protects only that class: put
`@EyesOnly(roles = "admin")` on every class a request can open (each page, each crud and its record class, each
page a dialog shows, and the button that opens that dialog).

## Build-time — several modules, one deployment

Each screen set is a framework-agnostic `@UI` module (`mateu-uidl` — plus `mateu-core` if it
extends archetypes like `AutoCrud` — and the indexer AP → `META-INF/mateu/ui-registrations`);
the shell app depends on each module **and** lists it on `annotationProcessorPaths`. That's exactly the two-step wiring in the **mateu-scaffold**
skill — do the UI-module pom for each module, and add one AP `<path>` per module in the app
pom. The shell's `@Menu` fields then reference types/routes from those modules.

Use when the modules live in the same team and ship together.

## Runtime — RemoteMenu (independent services)

The shell stays thin and aggregates remote UIs over HTTP. Each service owns and exposes its
own `@UI` root; the shell only says who serves what.

```java
// shell service
@UI("")
@Title("Operations Console")
public class ShellRoot {
    @Menu RemoteMenu orders   = new RemoteMenu("http://orders:8081", "/orders");
    @Menu RemoteMenu products = new RemoteMenu("http://products:8082", "/products");
}
```

```java
// the orders service (a separate deployable Mateu app)
@UI("/orders")
public class OrdersRoot {
    @Menu OrdersCrud orders;
    @Menu OrderLinesView lines;
}
```

`RemoteMenu` constructors (from `io.mateu.uidl.data.RemoteMenu`):

```java
new RemoteMenu(baseUrl)                    // pull the remote root menu
new RemoteMenu(baseUrl, route)             // pull a specific remote route
new RemoteMenu(baseUrl, explode)           // explode entries into the parent menu
new RemoteMenu(baseUrl, route, explode)
```

The shell's server reads each remote's descriptor (an absolute `baseUrl` as written; a relative
one against `mateu.self-base-url`; restrict targets with `mateu.remote.allowed-hosts`), and the
**browser** then asks each remote for its menu and screens — so every remote must allow the
shell's origin: `mateu.cors.allowed-origins=https://shell.example.com` (CORS is off by default).
A new screen in a service appears in the shell **without redeploying the shell**. Details (tokens,
deep links, wire versions): https://mateu.io/java-user-manual/build/using-external-mateu-uis/.

### Embed a remote UI *inside a page* (not just the menu)

Use the `MicroFrontend` component (fluent) to mount a remote route inside a form/section:

```java
MicroFrontend.builder().baseUrl("/_orders").route("/my-tasks").build();
```

## End-to-end procedure

1. Scaffold each service/module with **mateu-scaffold** (each service is a normal Mateu app;
   each build-time module is a framework-agnostic UI module).
2. Give every service a distinct `@UI("/x")` root and its own port.
3. In the shell, add `@Menu` fields: local types, `RemoteMenu(...)` for runtime services, or
   consumed-module types for build-time modules.
4. Runtime: set `mateu.cors.allowed-origins` on every remote to the shell's origin.
5. Run each service (**mateu-run**) and the shell; open the shell and confirm every menu
   entry resolves. For runtime, check the shell can reach each `baseUrl`.

## Related

- Build wiring per module/service → **mateu-scaffold**.
- Run/verify each service → **mateu-run**.
- Concept reference → the `mateu` skill's `reference/federation.md`; docs
  https://mateu.io/mateu-about/ui-federation/, https://mateu.io/mateu-about/shell-and-remote-menus/,
  https://mateu.io/mateu-about/microservices/.
- A third-party jar of `@UI` screens mounted IN-PROCESS (Spring): name its package in
  `mateu.ui.modules=com.vendor.ui` (or `@EnableMateuUiModules`) — Mateu does not scan other
  packages by itself.
- An app shell declared as data (`type: AppShell` YAML with `RemoteMenu` entries) → **mateu-yaml**.
