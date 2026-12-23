# F165 — How Mateu is built securely

Written 2026-12-22 on master at ef5bbc19 (Mateu 3.3.0). No app.

| Claim | Source |
|---|---|
| Four requirements (browser untrusted, closed by default, wire parity, inert renderers) | `doc/src/content/docs/reference/secure-development-lifecycle.mdx` §1 |
| Strict actions by default, CORS off until origins listed, detailed errors need `mateu.errors.detailed` | same §1 and §2 rows; `CLAUDE.md` "Security defaults" |
| STRIDE rows (printed) | same page §2 |
| A PR that changes a threat updates the page | same page, intro |
| CodeQL + dependency review per PR (high, licences) | `.github/workflows/codeql.yml`, `dependency-review.yml` (`fail-on-severity: high`, `allow-licenses`) |
| Scorecard + ZAP baseline weekly against the starter demo | `scorecard.yml`, `zap-baseline.yml` (cron Tuesdays, target `localhost:8089`) |
| Release signs, attaches SBOMs, records provenance | `buid-and-publish.yml`; `doc/…/reference/verify-downloads.mdx` |
| Adversarial test campaigns; patch releases | the 3.1.1/3.0.28 and 3.3.x security releases (CHANGELOG); support policy in `SECURITY.md` (latest minor only since 2026-12-23) |
| "Next" items | `design/secure-development-lifecycle.md` (same PR) — PLANNED |

Doc defect noticed while writing (not shown): the "Browser headers" row of the threat-model table has the mitigation text in
its Threat column (a missing cell), so `threats` prints a mitigation there; the `cut -c1-110` keeps the frame tidy.
Re-record after that row is fixed.
