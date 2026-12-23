# F165 — How Mateu is built securely

Written 2026-12-22 on master at ef5bbc19 (Mateu 3.3.0); corrected and re-recorded 2026-12-22 on master at 52965afa. No app.

| Claim | Source |
|---|---|
| Four requirements (browser untrusted, closed by default, wire parity, inert renderers) | `doc/src/content/docs/reference/secure-development-lifecycle.mdx` §1 |
| Strict actions by default, CORS off until origins listed, detailed errors need `mateu.errors.detailed` | same §1 and §2 rows; `CLAUDE.md` "Security defaults" |
| STRIDE rows (printed) | same page §2 |
| A PR that changes a threat updates the page | same page, intro |
| CodeQL + dependency review per PR (flags high, licences; dependency review is NOT a required check, so the video says "flags", not "refuses") | `.github/workflows/codeql.yml`, `dependency-review.yml` (`fail-on-severity: high`, `allow-licenses`) |
| Scorecard + ZAP baseline weekly against the starter demo | `scorecard.yml`, `zap-baseline.yml` (cron Tuesdays, target `localhost:8089`) |
| Release signs, attaches SBOMs, records provenance | `buid-and-publish.yml`; `doc/…/reference/verify-downloads.mdx` |
| Adversarial test campaigns; backports | the 3.1.1/3.0.28 and 3.3.x security releases (CHANGELOG); support policy in `SECURITY.md` |
| Coding agents follow the security rules | `CLAUDE.md` § "Security (rules for agents)" |
| "Next" items, checked against master 2026-12-22: Semgrep/SpotBugs ✗ (no workflow), fuzzing ✗, active DAST ✗ (ZAP baseline only), incident runbook only as an outline in the design doc (§6.6), not on the public page | `design/secure-development-lifecycle.md` |

Doc defect noticed while writing (not shown): the "Browser headers" row of the threat-model table has the mitigation text in
its Threat column (a missing cell), so `threats` printed a mitigation there.
Fixed on master; re-recorded from the current page on 2026-12-22.

Second review (2026-12-22): the `threats` command no longer ends in `cut -c1-110` (it cut the Browser headers row mid-word); the rows are wrapped at word boundaries with `fold -s -w 110`, part of the command shown, so the long Browser headers row shows whole without breaking a word.
