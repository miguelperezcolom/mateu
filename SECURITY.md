# Security policy

## Reporting a vulnerability

**Do not open a public issue, pull request or discussion for a security problem.**

Report it privately through GitHub's private vulnerability reporting:

1. Go to the repository's **Security** tab → **Advisories** →
   [**Report a vulnerability**](https://github.com/miguelperezcolom/mateu/security/advisories/new).
2. Describe the issue, the affected version(s) and module(s) (`mateu-mvc`, `mateu-vaadin`, the .NET or
   Python backend…), and how to reproduce it — a minimal `@UI` class or request is ideal.
3. Say whether you want to be credited, and how.

Only the maintainers and you can see the report. If you cannot use GitHub, ask on
[Discord](https://discord.gg/YFb9utDMYK) for a private contact channel — without details of the
vulnerability.

## What to expect

| Step | Target |
|---|---|
| Acknowledgement of your report | within **3 business days** |
| First assessment (accepted / needs info / not a vulnerability) and severity | within **10 business days** |
| Fix released for a **critical** or **high** severity issue | within **30 days** of the assessment |
| Fix released for **medium** / **low** severity | in the next scheduled release, within **90 days** |

We coordinate disclosure with you: the advisory is published (with a CVE when applicable) once a
fixed release is on Maven Central, normally no later than 90 days after the report. If a fix needs
longer, we tell you why and agree a new date.

## Supported versions

| Version | Supported |
|---|---|
| 3.8.x — the latest 3.8 release | ✅ security fixes, in the next patch release |
| 3.7.x | ❌ upgrade to the latest 3.8 |
| 3.6.x | ❌ upgrade to the latest 3.8 |
| 3.5.x | ❌ upgrade to the latest 3.8 |
| 3.4.x | ❌ upgrade to the latest 3.8 |
| 3.3.x | ❌ upgrade to the latest 3.8 |
| 3.2.x | ❌ upgrade to the latest 3.8 |
| 3.1.x | ❌ since 2026-12-23 — upgrade to the latest 3.8 (start with [Upgrading to 3.3](https://mateu.io/reference/upgrading-to-3-3/)) |
| 3.0.x | ❌ since 2026-12-23 — upgrade to the latest 3.8 (start with [Upgrading to 3.3](https://mateu.io/reference/upgrading-to-3-3/)) |
| Older 3.0 betas and alphas | ❌ — upgrade to the latest release ([migration guide](https://mateu.io/reference/migrating-from-alpha/)) |
| 1.x / 2.x | ❌ |

Security fixes go to the **latest minor of the current major** only, in its next patch release.
Older minors get no fixes: upgrade to the latest minor.

**This shortens what we had published.** Until 2026-12-23 this file promised critical and high severity
fixes for the previous minor for 6 months, and for 3.0 and 3.1 until June 2027. We withdrew that on
2026-12-23: 3.0.29 and 3.1.3 are the last releases of their lines. Moving to 3.3 is, for most
applications, a version bump plus the settings listed in [Upgrading to 3.3](https://mateu.io/reference/upgrading-to-3-3/).
The full policy, with the supported Java, .NET, Python and IDE versions, is the
[Support policy](https://mateu.io/reference/support-policy/). Every release attaches CycloneDX
SBOMs and a `SHA256SUMS` to its GitHub release, and every file it distributes has a build provenance
attestation — how to check them, and the signatures: [Verify what you download](https://mateu.io/reference/verify-downloads/).

## Scope

**Mateu is the UI. It helps with security; your application is responsible for it.** What Mateu says it does, it answers for.

**A vulnerability of Mateu** is Mateu not doing what it says. For example:

- a role you declared is not enforced;
- the server believes what the browser says about something Mateu drew as locked;
- something is shown to somebody who should not see it, although the application said so.

**The application's own**, and not a vulnerability of Mateu:

- no rule asks for a sign-in;
- no role is declared where one was needed;
- whose data it is: a store or a service that returns somebody else's record.

If you are not sure which one it is, report it: we would rather look. If our documentation told you to do something
unsafe, that is ours too. Who does what, in one page:
[What Mateu secures and what your application secures](https://mateu.io/deploy/who-secures-what/).

Which code: the framework artifacts published from this repository (`io.mateu:*` on Maven Central, the
.NET and Python packages, the web and native renderers, the Maven plugins and the IDE plugins).

Out of scope: the demo applications and their hosted instances (`demo.mateu.io`, `swapi.mateu.io`),
which run with throw-away data, and vulnerabilities in third-party dependencies that do not affect
Mateu — report those upstream (we track them with Dependabot and CodeQL). The dependency
advisories we cannot fix by upgrading, and the overrides we carry for the rest, are listed with
their reasons in [SECURITY-DEPENDENCIES.md](SECURITY-DEPENDENCIES.md).

## Hardening guidance

How to run a Mateu app safely — token verification, CSP, CORS, secrets in REST sources — is in
[Deploy to production](https://mateu.io/deploy/production-checklist/).

## Secure development lifecycle

Everything above in one page, with what CI checks: [Security](https://mateu.io/security/).

How security is handled while Mateu is developed — requirements, the STRIDE threat model, the
review checklist for security-sensitive pull requests, the checks CI runs and the release
checklist — is in [Secure development lifecycle](https://mateu.io/reference/secure-development-lifecycle/).
