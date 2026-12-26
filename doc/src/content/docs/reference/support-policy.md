---
title: "Support policy"
description: "Which Mateu versions get bug and security fixes, which Java, .NET, Python, framework, IDE and device versions are supported, and how to report a vulnerability."
---

This page says which releases receive fixes and which platforms a release supports. What may
change between releases — public API, deprecation, the wire — is in
[Stability & versioning](/reference/stability-and-versioning/); the limitations of the current
release are in [Known issues](/reference/known-issues/).

## Which versions get fixes

| Line | Bug fixes | Security fixes |
|---|---|---|
| **Latest minor of 3.x** (`3.N`) | ✅ in patch releases `3.N.x` | ✅ |
| Older 3.x minors (3.0, 3.1 and 3.2 today) | ❌ — upgrade to the latest minor | ❌ — upgrade to the latest minor |
| **3.0 pre-releases** (`-alpha.N`, `-beta.N`, `-rc.N`) | ❌ — upgrade to `3.0.0` | ❌ — upgrade to `3.0.0` |
| 1.x / 2.x | ❌ | ❌ |

- **Only the latest minor.** Fixes, security fixes included, go into the next patch release of the latest
  minor. Until 2026-12-23 this page promised critical and high severity fixes for the previous minor for
  6 months, and for 3.0 and 3.1 until June 2027. We withdrew that: 3.0.29 and 3.1.3 are the last
  releases of their lines. What changes when you move to 3.3 is in
  [Upgrading to 3.3](/reference/upgrading-to-3-3/).
- **Pre-releases.** The 3.0 alphas, betas and release candidates are not supported: `3.0.0`, the
  first stable release, replaces them and keeps no compatibility with them.
- **A minor is a safe upgrade.** A minor release never breaks the public API or the wire (see
  [Stability & versioning](/reference/stability-and-versioning/)), so the fix for a bug in an older
  minor is the upgrade.
- **Next major.** When `4.0` is released, the last `3.x` minor receives security fixes for
  **12 months**.
- **One version per app.** Every `io.mateu` artifact, the .NET packages, the Python wheel and the
  renderers of one release share one version number; a fix is released for all of them at once.
  Never mix versions in one app (use the `io.mateu:mateu-bom`).

## How mature each part is in 3.0

Not every part of Mateu carries the same promise. The fixes table above applies to all of them; what
changes is how complete each part is and whether its interface may still move.

| Level | What it means | In 3.0 |
|---|---|---|
| **Stable** | Covered by [Stability & versioning](/reference/stability-and-versioning/): no breaking change within 3.x, deprecations first | The Java authoring API (`mateu-uidl`) and archetypes, the Java adapters (Spring MVC, WebFlux, Quarkus, Micronaut, Helidon MP), YAML authoring (`specs/ui/**` and its schemas), static bundles, the wire, the Vaadin and Redwood web renderers — minus what is marked `@Experimental` |
| **Supported with documented gaps** | Fixed like everything else and under the same API rules, but it does not cover the whole Java surface yet; what it lacks is listed, row by row, in the [feature parity matrix](/reference/parity/) | The **.NET** (`Mateu.*`) and **Python** (`mateu-ui`) servers; the native renderers (React Native app, IntelliJ plugin / desktop app) |
| **Preview** | Usable and tested, but its behaviour, files and commands may change in any release, including a patch, and it is not part of the 3.0 promise | The **Figma → YAML** pipeline ([Figma design-to-code](/design-systems/figma/)), the **visual editor** ([Authoring with the visual editor](/define/yaml/visual-editor/)) and the **VS Code extension** ([IDE tooling](/native/ide-tooling/)) |

The YAML a preview tool writes is ordinary `specs/ui/**` YAML: the files are stable even where the
tool is not, so nothing you author with one is locked to it.

## Supported platforms

What a release is built and tested against. A version outside these ranges may work, but a problem
that only reproduces there is not treated as a bug.

### Servers

| Platform | Supported | Tested in CI |
|---|---|---|
| **Java** | 21 or later (the artifacts are compiled for Java 21) | 21 |
| Spring Boot (MVC and WebFlux) | 4.x — **Spring Boot 3 is not supported** | 4.1 |
| Quarkus | 3.x | 3.40 |
| Micronaut | 4.x, and 5.x on Java 25 | 4.10 (adapter tests and browser suites); 5.2 on Java 25 (adapter tests and the starter, not the browser suites) |
| Helidon MP | 4.x | 4.5 |
| Build tool | Maven 3.9+ or Gradle 8+ | Maven 3.9 |
| **.NET** (`Mateu.*` packages, ASP.NET Core) | `net10.0` | net10.0 |
| **Python** (`mateu-ui` on PyPI, FastAPI) | 3.11 or later; FastAPI ≥ 0.110, Pydantic 2 (≥ 2.6), PyYAML ≥ 6 | 3.11, 3.12, 3.13, and the lowest declared dependency versions |

The supported range of a runtime follows its vendor: when Microsoft ends support for a .NET
version, or Python for a Python version, Mateu drops it in the next minor and says so in the
CHANGELOG. .NET 8 reached its end of support on 10 November 2026, before the GA, so 3.0 targets
`net10.0` only.

### Renderers and tools

| Platform | Supported |
|---|---|
| **Web renderers** (Vaadin, Redwood) | current versions of Chrome, Edge, Firefox and Safari (desktop, and Safari on iOS / Chrome on Android). The Redwood renderer loads Oracle JET from Oracle's CDN, so the browser must reach it |
| **React Native app** | iOS and Android as supported by Expo SDK 57 (React Native 0.86) |
| **IntelliJ plugin** | IntelliJ IDEA 2025.2 and later (build `252` on, no upper bound). Verified with the JetBrains plugin verifier against 2025.2, 2025.3, 2026.1, 2026.2 and 2026.3 |
| **Desktop app** | macOS (Apple silicon and Intel), Windows x64 and Linux x64. Built on IntelliJ IDEA Open Source 2026.3 (Apache-2.0); the base follows that line's patch releases (2026.3.x), and each change of base asks installed apps to reinstall once |
| **VS Code extension** | VS Code 1.85 or later |
| **Node.js** | not needed to *use* Mateu — the renderers ship pre-built inside their jars. Building the renderers, the docs or the e2e suite from source needs Node 24 |

## Reporting a problem

- **Bugs and questions:** [GitHub issues](https://github.com/miguelperezcolom/mateu/issues) and
  [Discord](https://discord.gg/YFb9utDMYK). Say which Mateu version, server (Java adapter, .NET or
  Python) and renderer you use; a minimal `@UI` class or YAML file that reproduces it is ideal.
- **Security vulnerabilities:** never in a public issue. Report them privately through GitHub's
  [private vulnerability reporting](https://github.com/miguelperezcolom/mateu/security/advisories/new),
  as described in [SECURITY.md](https://github.com/miguelperezcolom/mateu/blob/master/SECURITY.md),
  which also states the response times (acknowledgement within 3 business days, a fix for critical
  and high severity within 30 days of the assessment).

- **Accessibility defects:** a GitHub issue, naming the renderer, the screen and the assistive
  technology. What Mateu claims today is in the
  [accessibility conformance report](/quality/accessibility-conformance/).

## Software bill of materials

Every framework release attaches CycloneDX SBOMs (JSON) to its
[GitHub release](https://github.com/miguelperezcolom/mateu/releases): one for the Maven artifacts,
one for the web renderer bundle (the production npm dependencies of the Vaadin renderer and the
shared client library), one for the Python wheel and one for the .NET packages. Use them to check a
release against your vulnerability scanner or licence policy. The dependency advisories that cannot
be fixed by upgrading are listed with their reasons in
[SECURITY-DEPENDENCIES.md](https://github.com/miguelperezcolom/mateu/blob/master/SECURITY-DEPENDENCIES.md).

## Signatures and provenance

Every artifact is signed where its channel allows it (OpenPGP on Maven Central, the registries' and
marketplaces' signatures, macOS notarization, Authenticode, the Android key), and every file a
release distributes has a GitHub build provenance attestation; the release assets also come with a
`SHA256SUMS`. How to check each one: [Verify what you download](/reference/verify-downloads/).
