---
title: Security
description: "Security at a glance: how to report a vulnerability, which versions get fixes, how advisories are published, what CI scans and how to verify a Mateu release."
---

This page brings together everything about Mateu's security in one place. It says how to report a
problem, which releases receive fixes, how a reported vulnerability becomes a fixed release and an
advisory, what is checked on every change, and how to verify what you download. How we develop
securely, practice by practice, is in [Secure development lifecycle](/reference/secure-development-lifecycle/).

## Report a vulnerability

Do **not** open a public issue, pull request or discussion. Use GitHub's private vulnerability reporting:
[**Report a vulnerability**](https://github.com/miguelperezcolom/mateu/security/advisories/new). Only
you and the maintainers can see the report. Tell us the affected version and module, and how to
reproduce it (a minimal `@UI` class or request is ideal). Also say whether, and how, you want to be credited.
[`SECURITY.md`](https://github.com/miguelperezcolom/mateu/blob/master/SECURITY.md) has the details and the
scope.

| Step | Target |
|---|---|
| Acknowledgement | within 3 business days |
| First assessment and severity | within 10 business days |
| Fixed release, critical or high | within 30 days of the assessment |
| Fixed release, medium or low | the next scheduled release, within 90 days |

## Supported versions and patches

Security fixes go to the **latest minor** of the current major, in its next patch release. Older minors,
3.0 and 3.1 included since 2026-12-23, get none: upgrade to the latest 3.5
([Upgrading to 3.3](/reference/upgrading-to-3-3/)). This replaces the 6 months for the previous minor,
and the June 2027 date for 3.0 and 3.1, that we had published. The current table is in
[`SECURITY.md`](https://github.com/miguelperezcolom/mateu/blob/master/SECURITY.md#supported-versions)
and the full policy (Java, .NET, Python and IDE versions included) is in the [Support policy](/reference/support-policy/).
All artifacts of one release share one version number, so a fix is released for all of them at once.

## How a vulnerability is handled

1. **Private until fixed.** The fix and its regression test are developed privately. Nothing about the
   vulnerability appears in a public branch, issue or chat before the fixed release is out.
2. **Neutral changes.** The fix reaches the public repository in a release pull request. Its commit
   messages describe the new behaviour, not the attack.
3. **Release, then advisory.** The fixed versions are published to Maven Central, npm, PyPI and NuGet,
   backported to every line the support policy covers. Then a GitHub security advisory is published. It names the
   affected and fixed versions, the impact, the CVSS score, any workaround and the reporter's credit. A
   CVE is requested for it. Advisories describe the problem and how to upgrade. They never contain an exploit recipe.
4. **Learn from it.** Each fixed vulnerability gets a regression test on every backend that has the
   feature. We search for the same kind of bug elsewhere, and the [threat model](/reference/secure-development-lifecycle/#2-threat-model)
   is updated.

Published advisories are listed at
[github.com/miguelperezcolom/mateu/security/advisories](https://github.com/miguelperezcolom/mateu/security/advisories).
Watch the repository with *Security alerts* on, or use Dependabot in your own project, to be told when one
affects you.

## What is checked

| When | Check | Status |
|---|---|---|
| Every pull request | Tests on every backend and renderer (required) | ✅ |
| Every pull request | CodeQL static analysis (Java/Kotlin, JavaScript/TypeScript, Python, C#) | ✅ runs; not yet a required check |
| Every pull request | Dependency review: new dependencies with a known high or critical vulnerability, or a licence outside the allow-list, are refused | ✅ |
| Every push | Secret scanning with push protection | ✅ |
| Weekly | OpenSSF Scorecard; OWASP ZAP **baseline** (passive) against a demo app; CodeQL on unchanged code; Dependabot updates | ✅ |
| Continuously | Dependabot security alerts. The advisories we cannot fix by upgrading are recorded, with reasons, in [`SECURITY-DEPENDENCIES.md`](https://github.com/miguelperezcolom/mateu/blob/master/SECURITY-DEPENDENCIES.md) | ✅ |
| Periodically | Adversarial test campaigns: deliberate misuse of every backend and renderer, looking for authorization and data-exposure bugs | ✅ first campaign December 2026 |
| Planned | A second static-analysis engine (Semgrep, SpotBugs with FindSecBugs), container and configuration scanning (Trivy), fuzzing of the wire format, active DAST against demo apps | 🔜 |

## Verify what you download

Every release is built by GitHub Actions from a tagged commit, never on a developer's machine:

- **Signatures**: GPG on Maven Central, and the PyPI and NuGet signatures. The Windows installer is signed through
  SignPath ([Code signing policy](/reference/code-signing-policy/)), and the macOS app is notarized.
- **Build provenance**: every distributed file has a SLSA build-provenance attestation. Check it with
  `gh attestation verify <file> --repo miguelperezcolom/mateu`.
- **Checksums**: `SHA256SUMS` on each GitHub release.
- **SBOMs**: CycloneDX SBOMs for the Maven, npm, Python and .NET artifacts, attached to each GitHub release.

Step by step, per artifact: [Verify what you download](/reference/verify-downloads/).

## Securing your app

Mateu ships closed by default (strict actions, CORS off, detailed errors off, baseline security headers).
It leaves sign-in and token verification to your host framework. Read these before going live:

- [Deploy to production](/deploy/production-checklist/): token verification, CSP, CORS, secrets.
- [Security in your code](/java-user-manual/advanced/security/): authorization with `@EyesOnly`, what a
  request can reach, securing fields, reading the current user.
- [Where the browser keeps the token](/java-user-manual/advanced/token-storage/).
