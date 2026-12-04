# Design — A2UI: rendering what an agent sends, and (later) emitting Mateu as A2UI

Status: **proposal** (2026-12-04). Research: [research.md#a2ui](research.md#a2ui).

A2UI v1.0 (Google, Apache-2.0, 2026-11) is a declarative UI payload:
- a surface with a **flat list** of components from a **catalog the client trusts**;
- a separate data model with `@path` bindings;
- `action` events that go back to the agent.

The basic catalog has ~18 components and **no table or listing**.

There are two directions with very different costs. The proposal is to do the first and leave the
second as a time-boxed **spike**.

## Direction 1 — Mateu RENDERS A2UI (proposed)

### Where
1. **In the chat** (`mateu-chat`, Redwood `chat.mjs`): an agent that answers with UI instead of text.
   The chat stream contract (`chatStream.ts`) already lets through any `{"event":…}`; we add:
   - `{"event":"a2ui","detail":<A2UI message v1.0>}` → creates or updates a surface **inside the
     conversation**, as one more answer bubble;
   - the surface's actions go back to the agent as a chat message
     `{"a2uiAction": {name, surfaceId, sourceComponentId, context}}` in the same conversation
     (the chat backend's contract: ADDITIVE, an agent that knows nothing of A2UI never receives one).
   - **Capabilities**: the chat announces `a2uiRendererCapabilities {supportedCatalogIds: [basic v1]}` in each
     request; without it an agent must not send A2UI (the spec's rule).
2. **On any screen**, as a component: `A2uiSurface` (uidl record + `A2uiSurfaceDto`, fluent/YAML).
   - Holds the messages (or a `source` that returns them); the surface's actions run a Mateu action
     (`actionId`) with `_a2uiAction` in the parameters.
   - For apps whose agents (A2A, AG-UI) already produce A2UI.

### How to draw it
| Renderer | Option |
|---|---|
| Vaadin/Aura (libs/mateu) | **the official `@a2ui/lit` renderer** (Apache-2.0) as a **lazy element** `mateu-a2ui-surface`, with the theme mapped to Lumo variables. Licence check with `check-frontend-licenses.mjs` |
| Primer/UI5/SLDS | `@a2ui/react` over the kit, or our own small renderer of the basic catalog onto `@kit` components (more coherent with the look) — decide |
| Redwood | our own renderer of the basic catalog onto oj-sp/oj-c (Spectra rules: their components, not ours) |
| React Native | own renderer (Paper) or none at first |
| IntelliJ | none at first |

Pure shared logic, conformance-tested like the other corpora:
- the message reducer (surface + JSON Pointer data model + `root` buffering);
- the `@checks` functions;
- action resolution.

Corpus `conformance/client/a2ui.json` (messages → resulting model/tree, action → payload),
run by libs/mateu (the reference), Redwood and RN.

### Security
- **Data only**: only the basic catalog. An unknown catalog or component is not drawn (the spec's rule).
- **Texts** escaped; **images** go through `safeHref`/the image policy; `openUrl` through `safeNavigate`.
- **Functions** with `requiresUserActivation` only after a gesture.
- **Inside a Mateu screen**: the `A2uiSurface` action reaches the server like any other (strict mode, gates).

## Direction 2 — Mateu EMITS A2UI (spike)

**Idea**: an A2UI client (Gemini Enterprise, an A2A agent with a Lit/Flutter renderer) draws a Mateu
screen. The models resemble each other:

| Mateu | A2UI |
|---|---|
| fragment | surface |
| state/data | data model |
| `RunActionRq` | `action` |
| UIIncrementDto | `updateComponents` + `updateDataModel` |

**Problems**:
- The basic catalog covers simple forms (TextField, CheckBox, ChoicePicker, DateTimeInput, Button, Card, Tabs,
  Row/Column), but **not listings, grids, wizards with progress, or most of the ~114 types**.
- Covering them takes a **Mateu catalog** (`catalogId https://mateu.io/a2ui/catalogs/v1`), which an
  outside client would not know (no fallback in A2UI).
- Mateu trees are nested; A2UI is flat with ids → the tree has to be flattened and re-identified.

**Time-boxed spike**: a server-side converter (Java, `core/application/a2ui`) `UIIncrementDto → A2UI`
for the basic-catalog subset (forms + buttons + texts + cards + tabs), and `action → RunActionRq`.
- Exposed as an MCP tool (`a2ui://` resources, A2UI's MCP binding).
- What cannot be expressed degrades to a `Text` "open in Mateu" with a link.

**The deliverable** is a report: what % of the demo screens converts; whether it is worth a Mateu catalog.

## Tests
- **Corpus** `a2ui.json` (Direction 1) in the three web clients and RN.
- **vitest/Redwood**: chat with an agent double sending A2UI and getting the action back.
- **Probe**: `e2e/a2ui-chat-probe.mjs` with a fake chat backend.
- **Spike**: goldens `UIIncrementDto → A2UI` for 5 corpus screens.

## Open decisions (for Miguel)
1. **Direction 1 only** (render) for now, and Direction 2 as a spike? (recommended)
2. **Where first**: chat, `A2uiSurface` component, or both?
3. **Vaadin**: the official Lit renderer (fast, with its own look) or our own over Vaadin components (coherent look, more work)?
4. **Version**: A2UI 1.0 only, or also accept 0.9.1 (which Gemini speaks today)?

## Estimate
- **Direction 1 in the chat (Vaadin + Redwood)**: medium.
- **`A2uiSurface` component in every renderer**: medium/large.
- **Spike for Direction 2**: small (time-boxed).
