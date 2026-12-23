# Secure development lifecycle — assessment and plan (Mateu, EventConductor, Modux)

Status: **canonical plan**, 2026-12-22. This document covers the three products (Mateu, EventConductor
and Modux) and the code Modux generates. EventConductor (`design/secure-development-lifecycle.md`) and
Modux (`docs/design/secure-development-lifecycle.md`) each keep a short companion with the evidence and
items for their own repository. They link here for the framework, the shared process and the templates.
When a shared rule changes, it changes here first.

What users read lives in each product's documentation, under **Security**:
[mateu.io/security](https://mateu.io/security/),
[EventConductor › Security](https://miguelperezcolom.github.io/eventconductor/guides/security/) and
[Modux › Security](https://modux.mateu.io/reference/security/). The documentation describes what is done
today. This document is the working plan: what is missing, in which order, and how we will know an item is done.

> **Public repository.** Nothing in this file describes an unfixed vulnerability, an exploit, or a
> customer or vendor. Embargoed work is tracked privately (see §6.3) and appears here only as an item
> with no detail, such as "close the open private review".

---

## 1. Framework

We map our practices to **NIST SSDF (SP 800-218 v1.1)** at the level of its practices (PO, PS, PW, RV).
Each practice is cross-referenced to an **OWASP SAMM v2** business function and to the **Microsoft SDL**
phase where it is mostly done. For software built with our products we add **OWASP ASVS 5.0**
(levels 1 and 2) and the **OWASP API Security Top 10 (2023)**.

| SSDF practice | What it asks | SAMM function / practice | MS SDL phase |
|---|---|---|---|
| PO.1 Define security requirements | Requirements for the software and for our own infrastructure | Governance / Policy & Compliance; Design / Security Requirements | Requirements |
| PO.2 Roles and responsibilities | Who does what in security, with training | Governance / Education & Guidance | Training |
| PO.3 Supporting toolchains | Tools that automate security checks | Implementation / Secure Build | Implementation |
| PO.4 Criteria for security checks | Gates, and the evidence they leave | Verification / Requirements-driven Testing | Verification, Release |
| PO.5 Secure environments | Hardened build, CI and development environments | Implementation / Secure Deployment | Implementation |
| PS.1 Protect all forms of code | Access control, branch protection, secret hygiene | Implementation / Secure Build | Implementation |
| PS.2 Release integrity | Signatures, checksums, provenance | Implementation / Secure Deployment | Release |
| PS.3 Archive and protect each release | SBOM, retained artefacts | Implementation / Secure Deployment | Release |
| PW.1 Design to meet requirements | Threat modelling, risk-based design | Design / Threat Assessment; Secure Architecture | Design |
| PW.2 Review the design | Design review against requirements | Verification / Architecture Assessment | Design |
| PW.4 Reuse well-secured software | Dependency choice and management, licences | Implementation / Secure Build (dependencies) | Implementation |
| PW.5 Secure coding practices | A coding standard and its enforcement | Implementation / Secure Build; Governance / Education | Implementation |
| PW.6 Build configuration | Compiler and build hardening, warnings as errors | Implementation / Secure Build | Implementation |
| PW.7 Review and analyse code | SAST, code review | Verification / Security Testing | Verification |
| PW.8 Test executable code | DAST, fuzzing, adversarial testing | Verification / Security Testing | Verification |
| PW.9 Secure defaults | Closed by default, documented switches | Design / Secure Architecture | Design, Release |
| RV.1 Identify vulnerabilities | Monitoring, intake, scanning of released code | Operations / Incident Management | Response |
| RV.2 Assess and remediate | Triage, SLA, fixes, advisories | Operations / Incident Management; Defect Management | Response |
| RV.3 Root-cause analysis | Learn from each vulnerability, find its siblings | Operations / Defect Management | Response |

**Maturity scale (per practice and repository).**
**0** Absent. **1** Ad hoc: done sometimes, not written down or not enforced. **2** Defined: written
down and mostly done, with gaps. **3** Managed: enforced by tooling or gates, and it leaves evidence.

---

## 2. Inventory: what each repository already does

Evidence was taken from the `main`/`master` branches and the GitHub API on 2026-12-22. "✓" means the
item is present and works, "~" partial, and "✗" absent.

### 2.1 Policy, disclosure and response

| | Mateu | EventConductor | Modux |
|---|---|---|---|
| `SECURITY.md` with private channel | ✓ `SECURITY.md` (PVR link, Discord fallback without details) | ✓ `SECURITY.md` (PVR, email, "not on Discord") | ✓ `SECURITY.md` (PVR) |
| GitHub private vulnerability reporting | ✓ enabled | ✓ enabled | ✓ enabled |
| Response SLA | ✓ ack 3 business days; first assessment 10; critical/high fix 30 days; medium/low 90 | ✓ ack 72 h; critical 7 d, high 30 d, medium 90 d | ✓ same as EventConductor |
| Supported versions | ✓ latest minor only, fixes in its next patch (previous-minor window withdrawn 2026-12-23); [Support policy](https://mateu.io/reference/support-policy/) | ~ "latest only" | ~ "latest only" |
| Advisories published | ✓ 14 published (Dec 2026), plus drafts in progress | ✓ 9 published (2.54.0, 2.55.0) | — none so far |
| CVE IDs on published advisories | ~ requested, none assigned yet | ~ requested, none assigned yet | — |
| Embargo procedure (private fix, neutral commits, advisory without recipe) | ~ followed in 3.1.1, 3.0.28 and 3.3.x, **not written down** | ~ followed in 2.54.0 and 2.55.0, **not written down** | ✗ not exercised yet |
| Dependency advisories we cannot fix, with reasons | ✓ `SECURITY-DEPENDENCIES.md` | ✗ | ✗ |
| Incident response runbook | ✗ | ✗ | ✗ |

### 2.2 Supply chain and CI

| | Mateu | EventConductor | Modux |
|---|---|---|---|
| CodeQL | ✓ `codeql.yml` (PR, push, weekly), `.github/codeql/` config | ✓ `codeql.yml`, **required** checks `Analyze (java-kotlin)`, `Analyze (javascript-typescript)` | ✓ `codeql.yml`, config skips vendored draw.io and built bundle |
| Dependabot updates + security updates | ✓ `dependabot.yml` (maven, npm ×n, actions…), security updates on | ✓ | ✓ |
| Dependency review on PRs (high+, licence allow-list) | ✓ `dependency-review.yml` | ✓ | ✓ |
| Secret scanning + push protection | ✓ / ✓ (non-provider patterns and validity checks off) | ✓ / ✓ (same) | ✓ / ✓ (same) |
| GitGuardian | ~ app checks every PR, not required | ~ same | ~ same |
| Trivy | ✗ | ✓ IaC + secret scan (`ci.yml`, **required**); image gate in `build-and-publish.yml` | ✗ (repo has a `Dockerfile` and a Helm chart) |
| SonarCloud | ~ app analyses PRs, quality gate failing, not required | ✗ | ✗ |
| SpotBugs/FindSecBugs, Error Prone, PMD | ✗ (SpotBugs and OWASP dependency-check are commented out in `backend/pom.xml`) | ✗ | ✗ |
| Semgrep | ✗ | ✗ | ✗ |
| CycloneDX SBOM attached to releases | ✓ Maven, npm, pip, .NET (`buid-and-publish.yml`) | ✓ Maven aggregate + per image (syft) | ~ generator + Maven plugin wired in `release.yml`, not yet on a published release (v0.6.8 carries only the plugin zip) |
| `SHA256SUMS` on releases | ✓ | ~ a `.sha256` per runner jar (hash only, no file name) | ✗ |
| GPG signatures (Maven Central) | ✓ (the key is fetched by fingerprint from keyserver.ubuntu.com; keys.openpgp.org serves it without a user id) | ✓ | ~ wired in the POM; Modux is not published on Central yet |
| Sigstore / cosign | ~ keyless via GitHub attestations; no container signing | ✓ images signed with cosign (keyless) | ~ via attestations only |
| SLSA build provenance (`actions/attest-build-provenance`) | ✓ every distributed file | ✓ jars and images | ~ wired for jars and the plugin zip; not yet on a published release |
| Platform code signing | ✓ Windows installer via SignPath ([Code signing policy](https://mateu.io/reference/code-signing-policy/)) | n/a | ✗ (`signPlugin` certificate not held) |
| Actions pinned by SHA | ✓ all | ✓ all | ✓ all |
| Top-level `permissions:` in every workflow | ✓ all | ~ 4 workflows without a top-level block (`codeql.yml` sets it per job; `publish-intellij-plugin.yml`, `publish-vscode-plugin.yml`, `publish-benchmark-image.yml` rely on the repository default, which is read) | ✓ all (release grants `contents: write` at workflow level) |
| Repository default workflow token | ✗ **write**, and Actions may approve PRs | ✓ read | ✓ read |
| OpenSSF Scorecard | ✓ weekly | ✓ weekly | ✓ weekly |
| Self-hosted runners | ✓ same-repo events only; release/publish on GitHub-hosted; fork PRs need approval (`all_external_contributors`) | ✓ same | ✓ same (`ci.yml` routes forks to `ubuntu-latest`) |

### 2.3 Repository protection

| | Mateu (`master`) | EventConductor (`main`) | Modux (`main`) |
|---|---|---|---|
| Branch protection | ✓ required `ci-ok`, `examples-ok`, `docs-ok`; linear history; no force push | ✓ 7 required checks (build, distributed, browser, Helm lint, Trivy, CodeQL ×2) | ✗ **not protected** |
| Required reviews | ✗ (single maintainer) | ✗ | ✗ |
| Admins bound by the rules | ✗ (admin merges are used) | ✗ | — |
| CODEOWNERS | ✓ | ✗ | ✗ |
| DCO sign-off | ✓ `CONTRIBUTING.md` | ~ | ✗ |

### 2.4 Design, verification and testing

| | Mateu | EventConductor | Modux |
|---|---|---|---|
| Public SDL page with STRIDE model | ✓ `doc/…/reference/secure-development-lifecycle.mdx` | ✓ `doc/…/guides/secure-development-lifecycle.md` (trust boundaries, ~50 rows) | ✓ `doc/…/reference/secure-development-lifecycle.mdx` (tool only; 3 rows "not reviewed yet") |
| Security design notes | ~ `design/security/` (one review) | ✓ `design/security-context.md` | ✗ |
| Security review checklist in PR template | ✓ | ✓ | ✓ (in the SDL page) |
| Threat model per feature | ✗ not required | ✗ not required | ✗ |
| ASVS mapping | ✗ | ✗ | ✗ (generated apps) |
| Adversarial test suite | ✓ four-hunter campaign (Dec 2026) → 3.1.1/3.0.28 and 3.3.x advisories | ✓ `TESTING.md §8` in CI; two hunting rounds → 2.54.0, 2.55.0 | ~ one read-only review of the tool and the generated code (Dec 2026, private) |
| DAST | ~ ZAP **baseline** (passive), weekly, starter demo | ~ ZAP baseline, weekly, series app | ~ ZAP baseline, weekly, generator server |
| Fuzzing | ✗ | ✗ (chaos campaign covers faults, not inputs) | ✗ |
| Stored-XSS browser tests | ~ renderer tests | ✓ Playwright journeys (`TESTING.md §8d`) | ✗ |

### 2.5 User-facing security documentation

| | Mateu | EventConductor | Modux |
|---|---|---|---|
| Production checklist / secure defaults | ✓ `deploy/production-checklist`, `java-user-manual/advanced/security` | ✓ `guides/security-defaults`, `guides/sensitive-data-and-encryption` | ~ `manual/roles`, `manual/scopes` (generated-app security is not described as such) |
| Verify a download | ✓ `reference/verify-downloads` | ✓ `guides/verifying-releases` | ~ a paragraph in the SDL page |
| Agent instructions with a security section | ~ rules scattered in `CLAUDE.md` | ✗ no root `AGENTS.md`/`CLAUDE.md` | ~ `AGENTS.md` section, out of date |

---

## 3. Gap analysis and maturity

### 3.1 Scores

| SSDF | Mateu | EC | Modux | Main gap |
|---|---|---|---|---|
| PO.1 Requirements | 2 | 2 | 1 | No ASVS baseline for apps built with Mateu or generated by Modux |
| PO.2 Roles & training | 1 | 1 | 1 | One maintainer plus agents; no written roles; agent instructions incomplete |
| PO.3 Toolchains | 2 | 3 | 2 | One SAST engine that gates (SonarCloud runs on Mateu PRs but its quality gate fails and nobody acts on it); no Trivy in Mateu and Modux |
| PO.4 Check criteria | 2 | 3 | 1 | Mateu: CodeQL is not a required check; Modux: no required checks at all |
| PO.5 Secure environments | 2 | 2 | 2 | Mateu repository default token is write; EC publish workflows without `permissions:` |
| PS.1 Protect code | 2 | 2 | 1 | Modux `main` unprotected; no reviews; secret-scanning extras off |
| PS.2 Release integrity | 3 | 3 | 1 | Modux: signing and provenance wired but not yet on a release, no checksums, unsigned IDE plugin; no image signing outside EC |
| PS.3 Archive / SBOM | 3 | 3 | 1 | Modux: SBOM wired but not yet on a release; none for the IDE plugin and the editor |
| PW.1 Design / threat model | 2 | 3 | 1 | No per-feature threat model; Modux has no generated-app threat model |
| PW.2 Design review | 2 | 2 | 1 | The checklist exists, but its use is not recorded |
| PW.4 Dependencies | 3 | 2 | 2 | EC and Modux have no written triage of advisories they cannot fix |
| PW.5 Secure coding | 2 | 2 | 1 | No written coding standard; Modux templates lack a context-escaping rule |
| PW.6 Build config | 1 | 1 | 1 | No Error Prone, SpotBugs, PMD or `-Werror` gates |
| PW.7 Code analysis | 2 | 2 | 2 | Open code-scanning backlog (Mateu 64, EC 54, Modux 13 at 2026-12-22, mostly Scorecard) |
| PW.8 Executable testing | 2 | 2 | 1 | Passive DAST only; no fuzzing; Modux has no adversarial suite |
| PW.9 Secure defaults | 3 | 3 | 1 | Modux generated-app defaults under review |
| RV.1 Identify | 2 | 2 | 2 | Dependabot highs open; no monitoring of released versions beyond Dependabot |
| RV.2 Remediate | 2 | 2 | 1 | Embargo procedure not written; CVE IDs pending; Modux process never exercised |
| RV.3 Root cause | 2 | 2 | 1 | A regression test per fix, but no written variant analysis |
| **Mean** | **2.1** | **2.2** | **1.3** | |

### 3.2 SAMM view

Each SAMM function is the average of the SSDF practices grouped under it: Governance (PO.1, PO.2), Design (PW.1, PW.9),
Implementation (PO.3, PO.5, PS.1–3, PW.4–6), Verification (PO.4, PW.2, PW.7, PW.8) and Operations (RV.1–3).

| SAMM function | Mateu | EC | Modux |
|---|---|---|---|
| Governance | 1.5 | 1.5 | 1.0 |
| Design | 2.5 | 3.0 | 1.0 |
| Implementation | 2.3 | 2.3 | 1.4 |
| Verification | 2.0 | 2.3 | 1.3 |
| Operations | 2.0 | 2.0 | 1.3 |

### 3.3 What the numbers mean

- **Mateu and EventConductor** are strong on release integrity (signatures, SBOMs, provenance), on secure
  defaults and on adversarial testing. What they lack is a **second analysis layer** (a second SAST engine,
  bug-pattern checks, fuzzing, active DAST), **written procedures** for the things we already do (embargo,
  incident response, variant analysis) and the **hygiene of open findings** (the code-scanning backlog).
- **Modux** has a supply-chain baseline wired for the tool itself (not yet exercised by a release), but its repository is unprotected. It has
  no threat model or security requirements for the code it generates, and the work after its first security
  review is still open. This is where most of the risk is: whatever Modux generates is copied into every
  application built with it.

---

## 4. Plan

Owners: **us** (maintainer + agents, through PRs) or **owner** (a setting or decision only the account
owner can make). Priority: **P0** now (days), **P1** next (weeks), **P2** next quarter.

### 4.1 Top 10

| # | P | Item | Repos | Owner | Acceptance criteria |
|---|---|---|---|---|---|
| 1 | P0 | Close the open private security work (the Modux review, any embargoed drafts) through the embargo procedure (§6.3) | Modux, Mateu | us + owner (publish) | Fixed release out; advisories published without recipes; CVE requested; the threat model in the SDL page updated |
| 2 | P0 | Repository settings: protect Modux `main`; Mateu default token **read** and Actions not allowed to approve PRs; require SHA-pinned actions; secret-scanning non-provider patterns + validity checks on all three | all | owner | `gh api` shows the settings; Scorecard "Branch-Protection" and "Token-Permissions" improve on the next weekly run |
| 3 | P0 | Least privilege everywhere: top-level `permissions: {}`/`contents: read` in the 4 EC workflows without one, job-level `contents: write` in the Modux release; make CodeQL required in Mateu (fold it into `ci-ok`) | EC, Modux, Mateu | us | Every workflow has a top-level `permissions:` block (a check script in CI fails otherwise); Mateu's required checks include CodeQL |
| 4 | P0 | Clear the code-scanning backlog: every CodeQL high/critical fixed or dismissed with a written reason; Scorecard findings fixed or accepted in a list | all | us | 0 open CodeQL alerts at high or above; Scorecard alerts ≤ the accepted list |
| 5 | P1 | Threat model per feature: the STRIDE section ([template](security/threat-model-template.md)) is required in every design note that touches a trust boundary; PR template links it | all | us | Template in each repo; the PR template asks for it; the next 3 security-relevant design notes have it |
| 6 | P1 | Second SAST layer: Semgrep (`p/java`, `p/typescript`, `p/secrets`, our own rules for known bug classes) and SpotBugs + FindSecBugs, report-only to SARIF, then a gate on new findings | all | us | SARIF in code scanning for both tools; after 4 weeks report-only, new high findings fail the PR |
| 7 | P1 | Container and IaC scanning + signing for all: Trivy `config`/`fs` on PRs in Mateu and Modux (Dockerfile, Helm, Compose, Terraform templates), image scan gate and cosign on every published image | Mateu, Modux | us | Required Trivy check; release refuses HIGH/CRITICAL; `cosign verify` documented and working |
| 8 | P1 | Write down the processes we already follow: embargo procedure, incident response runbook, variant analysis after each fix; CVE follow-up on every published advisory | all | us (docs) + owner (CVE requests) | §6 published in each product's docs; every published advisory has a CVE ID or a written reason |
| 9 | P1 | ASVS baselines: Mateu-built apps (what the framework gives, what the app must do) and Modux-generated apps (L1 by default, L2 opt-in), plus OWASP API Top 10 for generated APIs | Mateu, Modux | us | Public mapping pages; for Modux, a generated sample passes an automated L1 check list (ZAP + tests) in CI |
| 10 | P2 | Fuzzing and active DAST where they pay: Jazzer on the EC DSL loader and expression sandbox, the Modux model loader and importers, and the Mateu wire deserialisation; nightly ZAP full/API scan against demo apps on a GitHub-hosted runner | all | us | Fuzz targets run nightly (≥ 10 min each) with a corpus in the repo; crashes open issues privately; ZAP full scan results triaged in `.zap/rules.tsv` |

### 4.2 Full backlog by SSDF group

**PO — prepare the organisation**

| Item | P | Owner | Acceptance |
|---|---|---|---|
| Security section in `AGENTS.md`/`CLAUDE.md` of each repo (rules for agents: embargo, no secrets, closed by default, tests for mitigations, never publish exploit detail) | P0 | us | Present in the three repos (done in this pass) |
| Security requirements per product: keep the "Requirements" section of each SDL page, and add the ASVS baseline (item 9) | P1 | us | Linked from each SDL page |
| Secure coding standard (§5.2), one page per product, linked from CONTRIBUTING | P1 | us | Page exists; the PR checklist links it |
| Roles: write who triages reports, who decides embargo and release, who publishes advisories (owner), what agents may and may not do | P1 | us + owner | A section in each SDL page |
| Self-hosted runner policy written down (same-repo events only, nothing that publishes, fork PRs approved by a maintainer, ephemeral workspaces) | P1 | us | In each SDL page; workflow lint checks the `runs-on` expression |
| SonarCloud on Mateu: decide to keep it (fix the quality gate and make it a signal) or uninstall it; do not keep a red check nobody reads | P1 | us + owner (app) | Quality gate green or the app removed |
| Workflow lint: `actionlint` + `zizmor` (template injection, `pull_request_target`, excessive permissions) in CI | P1 | us | Required check in the three repos |

**PS — protect the software**

| Item | P | Owner | Acceptance |
|---|---|---|---|
| `SHA256SUMS` on EC and Modux releases (as Mateu; EC's per-jar `.sha256` files hold only the hash) | P1 | us | Release assets include it; verification page shows `sha256sum -c` |
| Mateu GPG release key: verify its e-mail on keys.openpgp.org so that server also serves the user id (keyserver.ubuntu.com already does, and the docs name it with the fingerprint) | P2 | owner | `gpg --keyserver hkps://keys.openpgp.org --recv-keys <fpr>` imports the key |
| Modux: cut a release with the current `release.yml` so signatures, SBOM and provenance exist on a published version; publish to Central | P1 | us + owner (Central secrets) | `gh attestation verify` passes on the release's assets |
| SBOM for every distributed artefact (IDE plugins, editor bundle, images) | P1 | us | Release attaches one SBOM per artefact family |
| IntelliJ plugin author signature (Modux, EC) | P2 | owner (certificate) | `verifyPluginSignature` passes in release |
| Tag protection / rulesets for `v*` and `plugins-v*` tags | P1 | owner | Only the maintainer can create release tags |

**PW — produce well-secured software**

| Item | P | Owner | Acceptance |
|---|---|---|---|
| Error Prone (with `-Werror` on a curated set) and PMD security rules | P2 | us | Build fails on the curated set |
| Generated code (Modux): context-aware escaping in templates, an adversarial-model test suite, a generated-app threat model, scanners in the generated CI, see the Modux plan section *Secure and standard-compliant generated code* | P0–P1 | us | Defined in the Modux companion and plan |
| Periodic adversarial campaigns: one round per product per quarter, the matrix in [`adversarial` method](#64-adversarial-campaigns), alternating products | P1 | us | A campaign report page per round (public part) |
| Stored-XSS browser tests for every renderer that interprets content (Mateu renderers, Modux editor) | P1 | us | Playwright journeys with a control, as in EC |

**RV — respond to vulnerabilities**

| Item | P | Owner | Acceptance |
|---|---|---|---|
| `SECURITY-DEPENDENCIES.md` in EC and Modux (as Mateu) | P1 | us | File exists; Dependabot dismissals cite it |
| Supported versions for EC and Modux beyond "latest" once they have users on older minors | P2 | owner (decision) | `SECURITY.md` table updated |
| Monthly security review: open alerts, Scorecard, advisories' CVE state, dependency triage | P1 | us | A dated entry per month in each `SECURITY-DEPENDENCIES.md` |
| Scan each release's own SBOM with Trivy/OSV after publishing (a scan of the Mateu 3.3.0 Maven SBOM on 2026-12-22 reported runtime dependencies with fixed versions available) and bump them in the next patch | P0 | us | Post-release SBOM scan in the release workflow; no HIGH/CRITICAL with a fix available in a released SBOM older than 30 days |

### 4.3 Release security gates (target state)

A release is published only when all of these hold. Items marked *(today)* are already enforced in at least one repository.

1. Required checks green on the release commit (tests, CodeQL *(today, EC)*, Trivy *(today, EC)*, dependency review).
2. No open CodeQL or Dependabot alert at high or critical without a written decision *(today, as a checklist item)*.
3. No new Semgrep/SpotBugs finding at high (after item 6).
4. Images scanned before push and refused on HIGH/CRITICAL *(today, EC)*.
5. SBOM, `SHA256SUMS`, provenance attestation and signatures produced by the release workflow; the post-release job verifies them (`gh attestation verify`, `cosign verify`) and fails the release if they do not check out.
6. CHANGELOG lists security-relevant changes and changed defaults *(today)*; during an embargo, the entry is neutral (§6.3).
7. For EC, the latest nightly chaos run on the commit is green *(today)*.

---

## 5. Shared rules

### 5.1 Threat modelling per feature

Every design note that adds or changes a trust boundary (a new endpoint, transport, credential, stored
secret, renderer of user content, generator template or importer) carries a **STRIDE** section built from
[`security/threat-model-template.md`](security/threat-model-template.md). The rows that survive go into the
product's public SDL page in the same PR. "Open" rows are allowed if they are explicit and say who mitigates them (the app, the deployment, or a later item).

### 5.2 Secure coding standard (summary)

1. **Closed by default.** A setting that opens access defaults to closed, logs which rule applies at start-up, and is listed in the product's secure-defaults page.
2. **Untrusted input is named.** Every entry point says what is untrusted (browser, definition, model, webhook, LLM output) and validates it as written: unknown keys fail.
3. **No client-chosen code paths.** A value from outside never selects a class, method, file path, URL host, shell argument or query fragment without an allow-list.
4. **Escape by context.** HTML, Java source, SQL, YAML, shell and URLs each have one helper; templates use it (Modux: no raw model string in generated code).
5. **Secrets belong to the operator.** They are read from configuration or a secret store, never from a definition or a model. They never reach a log, an exception message, an LLM or a response.
6. **One door per decision.** Authorization is decided in one component that every channel asks (REST, MCP, UI, events).
7. **Parity.** A rule enforced on one backend or transport is enforced on all of them, or the gap is documented.
8. **Every mitigation has a test that fails without it.** Every fixed vulnerability gets a regression test and a variant search (§6.5).

### 5.3 ASVS for software built with our products

- **Mateu-built apps.** The framework covers parts of V3 (frontend: CSP, headers, inert rendering), V4 (API:
  CORS off, CSRF reasoning), V8 (authorization: strict actions, `@EyesOnly`, hidden fields never sent),
  V2 (mass assignment dropped), V16 (error boundary with reference ids) and V13 (closed defaults). V6, V7, V9
  and V10 (authentication, sessions, tokens, OIDC) belong to the host framework, and the production checklist
  says how. Item 9 publishes this as a table with "framework / app / deployment" per requirement.
- **Modux-generated apps.** Target **L1 by default, L2 opt-in**, plus the API Security Top 10 for the
  generated REST APIs. The mapping, and its honest status, is in the Modux docs
  ([Security of generated applications](https://modux.mateu.io/reference/generated-app-security/)).
  The work items are in the Modux plan section *Secure and standard-compliant generated code*.

---

## 6. Processes

### 6.1 Intake

Reports arrive through GitHub private vulnerability reporting (enabled on the three repositories). Public
issues or chat messages that disclose a vulnerability are hidden or locked, and the reporter is pointed to the
private channel. Acknowledge within the SLA of the product's `SECURITY.md`.

### 6.2 Assessment

Reproduce the report on the latest release and on every supported line, and score it with CVSS 3.1 (4.0
when GitHub supports it for the ecosystem). Decide whether it is in scope (see each `SECURITY.md`). Record
the decision in the private advisory draft.

### 6.3 Embargo procedure (what we already do, written down)

1. **Private fix.** The fix is developed on a local branch or in the advisory's private fork. It is never pushed to a public branch while it is embargoed. Each embargoed fix comes with its regression test.
2. **One public PR per release.** When the release is ready, the embargoed commits are merged with the public
   work into a single release PR. Commit messages and the PR text are **neutral**: they describe the
   behaviour ("validate the identifier on the server") and never how to attack it.
3. **Release first.** The fixed version is published to every channel (Maven Central, npm, PyPI, NuGet,
   images, IDE marketplaces), with backports to the supported lines that the support policy requires.
4. **Advisory second.** The advisory is published once the artefacts are downloadable. It names the
   affected and fixed versions, the impact, the CVSS score, workarounds and credit. It contains **no exploit
   recipe**: no request bodies, no step-by-step reproduction. A CVE is requested through GitHub (CNA) at
   publication.
5. **Accidental disclosure.** If a fix or its description leaks early (a public PR, a chat message), the
   release is moved forward, and the advisory says the issue became public.
6. **CHANGELOG.** During the embargo the entry is neutral. After publication it links the advisory.

### 6.4 Adversarial campaigns

Once per quarter per product (alternating), plus before a major release. Hunters work from the
specification (docs, schema, design notes) and from the code. They deliberately misuse the product:
hostile definitions or models, wrong API sequences, races, huge or odd payloads, injection into
expressions and templates, authorization bypass attempts, duplicate or out-of-order events, and
misconfiguration. They test the full matrix (backends × renderers × modes for Mateu; databases × modes ×
transports × security on/off for EC; tool + generated stacks for Modux). Exploitable findings follow §6.3.
Each campaign has a public report page (without embargoed detail) under the product's quality section.

### 6.5 Variant analysis (root cause)

For every fixed vulnerability: (1) name the bug class, (2) search the codebase and the other two products
for siblings (CodeQL/Semgrep query when possible, then commit the query as a custom rule), (3) add the class
to the review checklist if it is new, (4) note the result in the private advisory draft.

### 6.6 Incident response (runbook outline)

Applies to a compromised credential or signing identity, a malicious release, a compromised dependency or
action, or active exploitation of a released version.

1. **Contain.** Revoke the credential or token (Central, npm, PyPI, NuGet, marketplace, cloud), disable the affected workflow, and yank or deprecate the affected artefacts where the registry allows it.
2. **Assess.** Use the provenance attestations and the SBOMs to decide which releases and which files are affected, and check the audit logs (GitHub, registries).
3. **Recover.** Rebuild from a known-good commit on GitHub-hosted runners, re-sign, and publish a fixed version.
4. **Communicate.** Publish an advisory (or a pinned issue for non-vulnerability incidents). Tell the users what to check: hashes, attestations.
5. **Learn.** Write a post-incident note (private, plus a public summary), and add the gap it found to this plan.

### 6.7 Agents

Agents work under the security sections of `AGENTS.md`/`CLAUDE.md`. They never push embargoed work to a public branch. They never write exploit steps, customer names or vendor names into a public repository. They never publish a release, an advisory or a post without the owner's decision. Every mitigation they write comes with a test that fails without it.

---

## 7. Review of this plan

Reviewed monthly with the security review (§4.2 RV). Scores in §3 are re-assessed every quarter. Each
change to a score names the evidence.
