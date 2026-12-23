---
title: "Native image (GraalVM)"
description: "Build a Mateu app as a GraalVM native executable on Spring Boot, Micronaut or Quarkus: no reflection configuration to write, the app starts in tens of milliseconds."
---

A Mateu app builds as a **GraalVM native executable** the way its framework builds any app — and you
write no reflection configuration for it.

| Runtime | How | What provides Mateu's native support |
|---|---|---|
| **Spring Boot** | `mvn -Pnative native:compile` (or `spring-boot:build-image -Pnative`) | `mateu-core` (since 3.0.3) |
| **Micronaut** | `mvn package -Dpackaging=native-image` (or `docker-native`) | `mateu-core` (since 3.0.3) |
| **Quarkus** | `quarkus build --native` / `mvn package -Dnative` | the [quarkus-mateu](https://docs.quarkiverse.io/quarkus-mateu/dev/) extension |

## Why it needs support at all

Mateu maps your view models **reflectively** at run time: it instantiates the class a request names,
walks its fields, methods and record components, fills its state from the form and invokes its
actions. It also reaches classes by name (a `routes.yaml` view model), through generic arguments
(`AutoCrud<Product>`) and through `@Menu` fields. A native image keeps only what the build can prove
reachable, so all of that has to be registered.

## What is registered

Mateu does not try to walk that graph — it would always miss some class. It registers the whole
surface instead:

- every class of Mateu's own artifacts;
- every class of each **application entry** of the classpath: a directory or jar one of whose
  classes refers to Mateu, or that carries `specs/ui` (third-party libraries never do) — and arrays
  of them;
- the renderer's assets, `specs/`, `META-INF/mateu` and the PWA files, the validation message
  bundle and the request proxy Mateu uses.

On Spring Boot, Micronaut and Helidon this is `MateuNativeImageFeature`, which `mateu-core` activates
through `META-INF/native-image/io.mateu/mateu-core/` as soon as it is on the classpath. On Quarkus
the extension does the same through Quarkus' build steps (and the feature stands aside).

The cost is a somewhat larger executable than a hand-tuned configuration would give. A class whose
members need a dependency your app does not have (OpenTelemetry, for example) is left out — it
could not run anyway.

## What has been verified

Built native and exercised in a browser: Java screens (forms, actions calling injected beans, a CRUD
— listing, create, edit — and validation messages) with the Vaadin and the Redwood renderers,
screens declared in YAML, on Spring Boot, Micronaut and Quarkus. CI builds the Spring Boot and
Micronaut starters native and smoke-tests them on every backend change.

Not verified in native yet: server-sent events (`LongTask`), federated menus, Excel/PDF exporters
(they are your beans), the MCP endpoint, and Helidon. If you build one of those native and something
is missing, please [open an issue](https://github.com/miguelperezcolom/mateu/issues).

## Requirements

What your framework requires for a native build: GraalVM (or Mandrel) for Java 21+ — 25 for
Micronaut 5 — or a container build. Nothing Mateu-specific.

The build itself is heavy: the Spring Boot starter peaked at about **6.4 GB** of memory and took under
two minutes on a 14-core laptop. Build on your machine or in CI, never on the small VM the app will
run on.

## On a small VM

Where a native executable pays off is a small machine running several apps: it starts in a fraction
of a second and needs a fraction of the JVM's memory. Measured on the repository's Spring Boot
starter (`starters/spring-mvc`, Mateu 3.3.0), each in a container capped at one CPU, after loading
its shell, home page and CRUD screens five times (ranges over several runs):

| | Start-up (Spring's "Started … in") | Memory in use (`docker stats`) | Container limit |
|---|---|---|---|
| JVM (Temurin 21, `-XX:MaxRAMPercentage=75`) | 3–4.3 s | 176–185 MiB | 512 MiB |
| Native (GraalVM 25) | 0.07–0.11 s | 46–49 MiB | 128 MiB |

Your numbers depend on the app and the machine; the ratio is what to expect. The executable is
large (about 140 MB for the starter) and its peak throughput under sustained load is usually below
a warmed-up JVM's — irrelevant for most back-office apps, worth measuring for a busy one.

### A native container image

[`deploy/single-vm/Dockerfile.native`](https://github.com/miguelperezcolom/mateu/blob/master/deploy/single-vm/Dockerfile.native)
builds the executable inside a GraalVM container — nothing to install locally — and copies it onto a
slim Debian base:

```bash
docker build -f Dockerfile.native --build-arg APP=my-mateu-app \
  -t registry.example.com/acme/my-mateu-app:2026.12.22-native .
```

Two things the runtime image must provide, both handled there:

- **glibc and zlib.** The executable links them dynamically; a distroless `base` image has no
  zlib and the app fails at start with `libz.so.1: cannot open shared object file`.
- **The libraries beside the executable.** When the app reaches AWT (images, fonts, PDF or Excel
  exporters) the build writes `libawt*.so` and a few other JDK libraries next to the executable, and
  they must stay in the same directory.

The image is built for the architecture of the machine that builds it: on an Apple Silicon Mac
that is `arm64`, right for Hetzner's Arm VMs (`cax`). For an x86 VM build it in CI on an x86 runner
(cross-building a native image under emulation is very slow).

Run it like any other image — in the [single-VM setup](/deploy/single-vm-docker-compose/), point
`APP_IMAGE` at it and set `APP_MEMORY=128m`.
