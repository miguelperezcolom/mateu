---
title: Secure development lifecycle
description: "How Mateu handles security across its lifecycle: requirements, the threat model, the review checklist, the checks CI runs, the release checklist and the response to vulnerabilities."
---

This page describes how security is handled while Mateu is developed. It is a working document: a
pull request that changes a threat or a mitigation updates it in the same pull request. How to report
a vulnerability, and the response targets, are in
[`SECURITY.md`](https://github.com/miguelperezcolom/mateu/blob/master/SECURITY.md). How to run an app
safely is in [Deploy to production](/deploy/production-checklist/). The security model of an app is in
[Security](/java-user-manual/advanced/security/).

## 1. Requirements

- **The browser is untrusted.** The client chooses every `serverSideType`, `actionId` and posted
  field. The server decides what a request may reach, on the Java, .NET and Python backends alike.
- **Closed by default.** Strict action mode is the default, CORS is off until origins are listed,
  and detailed errors need `mateu.errors.detailed=true`. A new setting that opens something defaults
  to closed and is documented in [Security](/java-user-manual/advanced/security/).
- **Wire parity.** A security rule enforced by one backend is enforced by all three, or the gap is
  stated in the docs and in the pull request.
- **Renderers keep values inert.** Anything a view model returns is data. A renderer that interprets
  HTML, markdown or expressions must do so without `eval`, under the strict CSP the web renderer
  supports.

## 2. Threat model

STRIDE: **S**poofing, **T**ampering, **R**epudiation, **I**nformation disclosure, **D**enial of
service, **E**levation of privilege. "Open" marks what the framework leaves to the application or to
the deployment, or what is still to be done.

| | Area | Threat | Mitigation | Open |
|---|---|---|---|---|
| S | Sign-in | A forged identity | Identity comes from the host framework (Spring Security, Quarkus, Micronaut, Helidon, ASP.NET Core, FastAPI). Mateu reads the authenticated principal and its token claims | Token verification is the host's job (see the production checklist) |
| E | Actions | The client calls a public method that was never a button | Strict action mode (`mateu.actions.strict`, on by default; always on in .NET and Python): only declared or advertised actions run. Advertised ids are remembered per view class and per caller. Anything else gets 403 | `mateu.actions.strict=false` restores the old convention for unmigrated apps |
| E | Types | The client names an arbitrary class as `serverSideType` | Only exposed and reachable view types resolve. Anything else gets 403 and is logged | — |
| E/I | Authorization | Hidden data or actions reached directly | `@EyesOnly` and `@DisabledUnless` are enforced when an action is invoked, not only when it is drawn. Hidden field values are never sent, nor usable to sort or filter | — |
| T | Writes | Mass assignment: posting fields the form did not offer | Posted values for hidden, read-only or locked fields are dropped at any depth. Saves start from the stored record | — |
| T | CSRF | A cross-site page triggers actions | Mateu's JSON calls are exempt from Spring CSRF only because a cross-origin JSON `POST` needs a CORS preflight, and CORS is off unless `mateu.cors.allowed-origins` is set. Form, multipart and text requests keep the check | An app that opens CORS widely reopens the risk |
| I | Credentials in the browser | The token leaks to another origin | The token, the session id and `@AppContext` go only to the page's origin, the `<mateu-ui>` base URL, the remotes the app names, and listed `mateu-credential-origins` | Token storage in the browser is inherently exposed to XSS on the same origin |
| T | XSS | Stored values or expressions run as script | Renderers evaluate rules and expressions with Mateu's own evaluator, never `eval` or `new Function`. The web renderer works under a strict CSP (no `unsafe-eval`) | An app that ships no CSP, or adds `unsafe-inline` scripts, loses that defence |
| T/I | Browser headers | `SecurityHeaders` (core), applied by every backend (Spring MVC and WebFlux filters, Micronaut, Quarkus and Helidon routes, the TypeScript, Python and .NET servers; the parity contract checks each Java adapter). By default: a baseline CSP (`object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'`), `X-Content-Type-Options`, `Referrer-Policy`, a `Permissions-Policy` that leaves the camera, microphone and location to the app only, and COOP `same-origin-allow-popups`. `mateu.security-headers.strict-csp=true` sends the strict policy (scripts and connections `'self'` plus listed origins, no `eval`) | The default CSP does not restrict script or connection origins, because federation, direct REST sources, Redwood and identity providers load from elsewhere. An app hardens it with `strict-csp` and its origins (production checklist §6) |
| I | Errors | Stack traces or internals leak in toasts | Only `UserFacingException` and validation messages are shown. Anything else shows a reference id. Detailed errors need `mateu.errors.detailed=true` | — |
| E | Remote sources | SSRF through REST sources or remote menus | `proxy: true` sources stay on the server, and server calls to remotes are limited by `mateu.remote.allowed-hosts` | — |
| D | Listings | A huge page request exhausts the server | `mateu.listing.max-page-size` (500 by default) | No request rate limiting in the framework: put it at the gateway |
| R | Actions | A user denies an action | — | Auditing is the application's job. Mateu provides the caller to actions ("Reading the current user in actions") |
| T | Supply chain | A tampered artifact, or a compromised dependency or action | CycloneDX SBOMs and `SHA256SUMS` on every release, build provenance for every distributed file ([Verify what you download](/reference/verify-downloads/)), Dependabot, CodeQL, dependency review on pull requests, actions pinned by SHA, OpenSSF Scorecard | Advisories that cannot be fixed by upgrading are tracked in `SECURITY-DEPENDENCIES.md` |

## 3. Implementation

- Commits are signed off (DCO). No secrets in the repository: secret scanning with push protection is on.
- GitHub Actions are pinned by commit SHA, and workflows declare minimal token permissions.
- A rule enforced on one backend is ported to the other two, with a test on each (`*SyncTest` and
  the per-backend suites).

### Security review checklist

A pull request that touches action or type resolution, authorization (`@EyesOnly` and the like),
writes, sign-in or token handling, CORS/CSRF/CSP, remote calls, a renderer that interprets content, or
`.github/` ticks the security box in the pull request template and answers:

1. Which caller reaches the new code, and which rule stops one who should not, on every backend?
2. Is it closed by default?
3. Can a client-chosen value reach a class lookup, a method call, a query, a URL or unescaped HTML?
4. Can a hidden value, a token or an internal error reach the response?
5. Is there a test that fails without the mitigation, on each backend that has the feature?
6. Did this threat model change? If so, it is updated in the same pull request.

## 4. Verification

| When | Check |
|---|---|
| Every pull request | Tests on all backends and renderers; CodeQL; dependency review (vulnerabilities rated high or above, and licences outside the allow-list) |
| Weekly | OpenSSF Scorecard; OWASP ZAP baseline against the starter demo on the latest release (passive: headers, cookies, CORS, error disclosure; accepted findings with reasons in `.zap/rules.tsv`); CodeQL; Dependabot version updates |
| Continuously | Dependabot security alerts and updates; secret scanning |

## 5. Release

Before a release:

- [ ] CI is green and no high or critical CodeQL or Dependabot alert is open without a decision
      recorded in `SECURITY-DEPENDENCIES.md`.
- [ ] Security-relevant changes, and any change to a default, are in `CHANGELOG.md`.
- [ ] This page matches the release.

The release attaches the SBOMs, `SHA256SUMS` and provenance described in
[Verify what you download](/reference/verify-downloads/).

## 6. Response

Reports arrive through GitHub private vulnerability reporting. Targets and supported versions are in
`SECURITY.md` and the [Support policy](/reference/support-policy/). Every fixed vulnerability gets a
regression test on each affected backend and an update to this page.
