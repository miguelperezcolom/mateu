---
title: "Service-owned UI modules"
---

In a microservices architecture, each service owns and exposes its own UI. A shell application aggregates them into a unified interface using `RemoteMenu`. This is the pattern that makes Mateu a UI orchestration layer — not a monolithic frontend that all teams must coordinate.

**Prerequisite:** understand [Mateu in hexagonal architecture](/java-user-manual/real-world/mateu-in-hexagonal-architecture/) — service-owned UI is the natural consequence of treating the UI as an inbound adapter per bounded context.

---

## The pattern

:::note[Imports]
The samples leave out their `import` lines and compile with single-type imports. Some names exist
in two Mateu packages (the `@Menu` annotation and the `Menu` record, `@Button` and `Button`…), so
wildcard imports of both packages fail with "reference is ambiguous" — see
[Java imports](/reference/java-imports/).
:::

Each service defines its own `@UI` and navigation:

```java
// In the content-service backend
@UI("/_content-service")
public class ContentServiceApp {

    @Menu
    Pages pages;

    @Menu
    Templates templates;

    @Menu
    Settings settings;
}

@EyesOnly(roles = "admin")      // on the page, not on the menu entry
public class Settings {
    String note;
}
```

The shell application pulls the remote service's menu and embeds it:

```java
// In the shell / backoffice
@UI("")
public class Shell {

    @Menu
    Home home;

    @Menu
    RemoteMenu contentService = new RemoteMenu(
            "Content",
            "https://content-service.internal/_content-service"
    );

    @Menu
    RemoteMenu analyticsService = new RemoteMenu(
            "Analytics",
            "https://analytics-service.internal/_analytics"
    );
}
```

The shell renders the combined navigation. Clicking a remote menu item proxies the request to the owning service.

```mermaid
flowchart TD
    Browser --> Shell["Shell / Backoffice\n@UI(\"\")"]
    Shell -->|RemoteMenu| CS["Content Service\n@UI(\"/_content-service\")"]
    Shell -->|RemoteMenu| AS["Analytics Service\n@UI(\"/_analytics\")"]
    Shell -->|local menu| Home["Home page"]
    CS --> CSMenu["Pages · Templates · Settings"]
    AS --> ASMenu["Dashboards · Reports"]
```

---

## Why service-owned UI

| Concern | Benefit |
|---|---|
| Independent deployment | Each service's UI deploys with the service |
| Clear boundaries | UI logic lives with domain logic |
| No shared frontend | No coordination of a monolithic frontend repo |
| Authorization | Each service checks in its own use cases, and declares its own `@EyesOnly` roles |
| Testability | Each UI module can be tested in isolation |

---

## What each service exposes

Each service is a standard Mateu application:

```java
@UI("/_orders")
public class OrdersServiceUI {

    @Menu
    OrdersOrchestrator orders;

    @Menu
    ReportsPage reports;
}

@EyesOnly(roles = "manager")
public class ReportsPage {
    String note;
}
```

A role on a menu entry does not protect the page it opens, and one on the `@UI` class protects only that class: put it
on every page, and on the forms and lists inside it ([Give permissions](/deploy/sign-in/#give-permissions)).

The `@UI` path acts as the namespace for all routes in that service.

---

## Navigation within a service

Pages within a service are declared in a `routes.yaml` file tagged with the service's mount as its `basePath` (see [route registry](/concepts/routes-and-mounts/)):

```java
public class OrderDetailPage implements ComponentTreeSupplier {
    // ...
}
```

```yaml
# src/main/resources/specs/ui/orders-routes.yaml
type: Routes
basePath: /_orders
routes:
  - route: order-detail/:id
    viewModel: com.example.OrderDetailPage
```

Routes are scoped to the service. The shell navigates to them by assembling `service-base-url + route`.

---

## Security model

Each service validates `@EyesOnly` independently using the JWT token forwarded by the shell:

```
User browser → Shell (aggregates menus) → Service backend (validates @EyesOnly)
```

A user who lacks the required role sees the menu entry hidden in the service's response — not just in the shell.

---

---

## Shared UI library (single deployable)

A simpler variant of the same idea: package your `@UI` classes into a plain Java library and
let one or more Spring Boot apps depend on it. All services compile into a single deployable;
no `RemoteMenu` or HTTP federation required.

### 1. Create the UI library module

The library only needs `io.mateu:mateu-uidl` — no framework dependency:

```xml
<dependency>
    <groupId>io.mateu</groupId>
    <artifactId>mateu-uidl</artifactId>
    <version>${mateu.version}</version>
</dependency>
```

Add the **indexer** annotation processor so that the library's `@UI` classes are discoverable
by downstream modules at compile time:

```xml
<dependency>
    <groupId>io.mateu</groupId>
    <artifactId>mateu-annotation-processor-indexer</artifactId>
    <version>${mateu.version}</version>
    <scope>provided</scope>
</dependency>
```

And configure it in the compiler plugin:

```xml
<plugin>
    <groupId>org.apache.maven.plugins</groupId>
    <artifactId>maven-compiler-plugin</artifactId>
    <configuration>
        <annotationProcessorPaths>
            <path>
                <groupId>io.mateu</groupId>
                <artifactId>mateu-annotation-processor-indexer</artifactId>
                <version>${mateu.version}</version>
            </path>
        </annotationProcessorPaths>
    </configuration>
</plugin>
```

When the library is compiled, `MateuUIIndexerProcessor` writes a manifest
`META-INF/mateu/ui-registrations` into the jar listing every `@UI` class.

### 2. Consume the library in the app

Add the library to `<dependencies>` as usual, **and also** to `<annotationProcessorPaths>` so
the framework-specific processor can read the manifest at compile time:

```xml
<!-- regular runtime dependency -->
<dependency>
    <groupId>com.example</groupId>
    <artifactId>my-ui-lib</artifactId>
    <version>1.0.0</version>
</dependency>
```

```xml
<plugin>
    <groupId>org.apache.maven.plugins</groupId>
    <artifactId>maven-compiler-plugin</artifactId>
    <configuration>
        <annotationProcessorPaths>
            <path><!-- lombok --></path>
            <path>
                <groupId>io.mateu</groupId>
                <artifactId>mateu-annotation-processor-mvc</artifactId>
                <version>${mateu.version}</version>
            </path>
            <!-- also put the UI library here so the processor can read
                 META-INF/mateu/ui-registrations from its jar -->
            <path>
                <groupId>com.example</groupId>
                <artifactId>my-ui-lib</artifactId>
                <version>1.0.0</version>
            </path>
        </annotationProcessorPaths>
    </configuration>
</plugin>
```

Mateu's `MateuIndexedUIProcessor` fires during the app's compilation, reads the manifest from
the library jar, and generates the controllers (`MyPageController`,
`MyPageMateuController`, …) exactly as if the `@UI` classes were in the app's own sources.

> **Why does the library need to be on the annotation processor classpath?**
> Annotation processors run in their own classloader, separate from the regular compile
> classpath. Adding the library to `<annotationProcessorPaths>` ensures the processor can
> load `META-INF/mateu/ui-registrations` from the jar.

**Spring Boot: scan the library's package.** The generated controllers live in the library's
package (next to its `@UI` classes). When that package is not under your main class's, Spring does
not see them — the mount answers 404 and its screens "Page not found" — until you name it, either
on the main class or in configuration:

```java
@SpringBootApplication(scanBasePackages = {"com.example.myapp", "com.example.myui"})
```

```properties
# application.properties — the same, without touching the main class
mateu.ui.modules=com.example.myui
```

Never add `io.mateu` to `scanBasePackages`: Mateu's own beans come with the adapter's
auto-configuration. Quarkus, Micronaut and Helidon discover the library per jar and need neither.
See [Using external Mateu UIs](/java-user-manual/build/using-external-mateu-uis/).

---

## Next

- [Distributed control plane](/java-user-manual/real-world/distributed-control-plane/) — a full case study that uses this pattern across four services
- [Security](/java-user-manual/advanced/security/) — roles with `@EyesOnly`, and what the server does with them
- [Navigation and menus](/java-user-manual/build/navigation-and-menus/) — `RemoteMenu` reference
