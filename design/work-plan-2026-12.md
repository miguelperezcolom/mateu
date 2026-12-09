# Work plan — December 2026 (home session, started 2026-12-05)

Written so the work can be picked up if a session is interrupted. Progress emails go to the
owner (Gmail thread "Mateu — plan de trabajo diciembre"). Update the checkboxes as you go.

## 1. Cross-renderer UX tests — branch `feat/cross-renderer-ux-tests` (clone ~/IdeaProjects/mateu-wt-uxtests)

Design: [renderers/cross-renderer-ux-tests.md](renderers/cross-renderer-ux-tests.md).

- [x] Design doc
- [x] Suite skeleton: `e2e/tests/ux/` — renderers.ts (adapter + named gaps), catalogue.ts,
      checks.ts (renders / readable / overflow / cut / targets / axe), baseline.ts (ratchet),
      ux-catalogue.spec.ts (Layer A), ux-tasks.spec.ts (Layer B), `e2e/ux-baseline.mjs`
      (globalTeardown, `UX_BASELINE_WRITE=true`); projects `ux-<renderer>` in playwright.config.ts
- [x] Baselines written for the six renderers (from the Linux CI runners) (run against mvc-app1 built per renderer:
      `mvn package -pl apps/mvc-app1 -Dmateu.renderer=<jar> -Dsut.build.dir=target-ux-<id>`)
- [x] Layer B: fix the task specs or record named gaps (first run 2026-12-05: menu+Back fails on
      Redwood/Primer/UI5/SLDS, collection-detail on Vaadin/Aura/Redwood — check spec vs renderer)
- [x] `tests/renderer/**` under the ux projects: record the gaps of Primer/UI5/SLDS
- [x] CI: one step per renderer job (`UX_RENDERER=<id> npx playwright test --project ux-<id>`)
- [ ] Fix the small findings (Aura hero contrast = PR #1370), summarise the backlog in the PR
- [ ] Drill-down scenario (several listings → detail → deeper), see §3
- [x] Docs (e2e/README.md, renderer-e2e-strategy.md), PR, CI green, merge (#1386, 2026-12-05)
- [ ] Generated coverage page per renderer (proposed to the owner)

## 2. Datasets: list or tree, everywhere — agent in ~/IdeaProjects/mateu-wt-cdtree

Owner: "any listing should be a list or a tree — it is navigation through a dataset, with or
without hierarchy". The generic tree listing exists (`GridLayout.tree` + `children`, drawn by every
renderer). The agent makes collection-detail use that one listing (Java, .NET, Python, YAML
`CollectionDetailPage`, every web renderer) and reports which other archetypes (TodoList,
SmartSearch, HeroSearch…) draw their own card lists.

- [x] PR #1385 merged 2026-12-05 (collection-detail on the one listing, list or tree; TodoList left as follow-up)

## 3. Navigating datasets in depth — design doc first

Owner: "not just listing → detail: several listings down to a detail, then deeper from the
detail". Write `design/navigation-in-depth.md`: what exists (rowRoute, routes.yaml children,
detail with listings in tabs/sections, breadcrumbs, peerNav), what is missing (a trail that shows
each level with its record, Back keeping filters/page/row, parent context passed declaratively,
archetypes assuming one level), one model across Java/YAML/.NET/Python, what each renderer draws.
Related memory: breadcrumb switcher design (GitHub-style dropdown in the breadcrumb).

- [x] Design doc (PR #1388) — approved 2026-12-05
- [ ] Phase 1 (display page|slot, route scope, relative rowRoute) — PR #1389, merge when green
- [ ] Phases 2–6 (trail, Back restore, auto prev/next, switcher, archetypes, UX task)

## 4. Agent UI protocols (design/agent-ui-protocols on branch `design/agent-ui-protocols`)

Decided 2026-12-04 (owner delegated): WebMCP → MCP Apps → A2UI direction 1 → A2UI direction 2 spike.

- [ ] (agent working) WebMCP PR #1377 (Vaadin + Aura): CI red — `ApiStabilityListTest` (stability page not
      regenerated), tooling-tests, SonarCloud. Fix, merge.
- [ ] WebMCP on Redwood (follow-up PR), then the React renderers
- [ ] MCP Apps
- [ ] A2UI direction 1 (chat), then the direction 2 spike

## 5. Aura renderer leftovers

- [ ] PR #1370 (hero secondary buttons readable) — CI after the merge of master; merge
- [x] Play: production access requested by the owner 2026-12-05; ~/Downloads/mateu-1.2.0-200006.aab built + signed for him to upload
- [ ] Re-cut the video scene 1:01–1:03 (~/IdeaProjects/mateu-native-demo/video, chapter 07) with
      the fixed bundle, upload to YouTube (playlist "Mateu deep dives"), LinkedIn post + first comment
- [ ] The Aura bugs the owner mentioned at the office: ASK which ones (not recorded anywhere)

## 7. Zero gaps (owner, 2026-12-05: "no gaps of any kind anywhere — renderers incl. natives, and backends")

- [ ] Primer/UI5/SLDS: close the named gaps (agent, branch feat/zero-gaps-primer; 2 were spec bugs, fixed)
- [ ] Two-level menu on Primer — the owner's office session is fixing it
- [ ] Redwood gaps; React Native + IntelliJ (need a suite that measures them first); .NET/Python parity rows
- [ ] Afterwards: missing videos, playlists, LinkedIn posts

## 8. AI video (owner, 2026-12-05)

A deep-dive "Mateu and AI agents": WebMCP (the browser's agent operates the screen), MCP Apps (a Mateu
screen inside the agent's conversation), A2UI (an agent draws UI, Mateu paints it), plus what exists
(server MCP, live session, desktop MCP, `agent` origin). Recorded on real apps once §4 is done; then a
LinkedIn post. Order: WebMCP → MCP Apps → A2UI → video.

## 6. A TypeScript backend? (owner's question, 2026-12-05)

Go and Rust: no (Go discarded 2026-07-11, CLAUDE.md; Rust: small audience for business back
offices, same lockstep cost). TypeScript: the one that makes sense — large audience (Node/Bun/Deno,
NestJS), the browser expander + libs/mateu + the client conformance runners are already TS, and it
fits the static-site line. Types vanish at runtime → schema-first (Zod-like) or decorators with
explicit metadata, not a reflective mapper.

- [ ] Design doc with measured cost, then a bounded spike (the Products CRUD starter passing the
      conformance corpus). After the threads above unless the owner moves it up.

## Rules

- Each piece of work in its own clone + branch; never run desktop installer builds locally.
- Release only when asked, with `git log <last tag>..origin/master` checked first.
- An email per milestone (Hecho / En curso / Para ti).
