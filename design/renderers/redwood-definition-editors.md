# Editing forms and workflows on Redwood

Status: proposal, 2026-12-23. Not implemented.

## Today

`FormEditor` and `Workflow` hold a definition as JSON. Lumo, Aura, Primer, UI5, SLDS and React Native edit
it. Redwood only shows it: the form as a preview with the real fields, the workflow as a numbered flow
(`apps/redwood/poc/core/display.mjs`; `partial` in `coverage.mjs`).

The rules already exist without a UI: `frontend/app/react-native/src/renderer/definitionModel.ts` adds,
moves, duplicates and edits fields and steps, and serializes the JSON. The three React kits use it as it is.

## Options

| | How | For | Against |
|---|---|---|---|
| A | **Native**: the current read-only view plus actions, each field's or step's properties in an `oj-dialog`, over `definitionModel.ts` | looks and works like Redwood; accessible JET controls; one set of rules with five renderers; no new runtime | new atoms and an action chain |
| B | Mount the Lit editors (`mateu-form-editor`, `mateu-workflow`) from a separate module, as the offline module is | least code; the same editor as Lumo, diagram included | Lumo's look inside Redwood; Lit and SortableJS shipped to it; a second set of dialogs, focus rules and texts |
| C | Leave it read-only and say so in the docs | nothing to do | Redwood stays behind the others |

## Recommendation: A, in two steps

1. **FormEditor.** Settings, then the list of fields with add, edit, duplicate, delete and move up / down.
2. **Workflow.** The same list and dialogs for the steps. The diagram stays an overview drawn from the
   definition, as on Primer: dragging nodes is not part of it.

Shared by both:

- `definitionModel.ts` is built into the bridge the way the page expander is (`make-expander.mjs`), never
  copied by hand.
- Each change writes the JSON into the state under the component's id, so the screen's own save action
  sends it, as on the other renderers.
- The properties dialog is one atom fed by a list of properties, not one template per type.

## Risks

- Visual Builder's CSP does not allow building expressions in templates: every label, id and state is
  computed in the projection.
- A re-projection must not lose what is being typed in the dialog. Keep the draft in its own variable until
  the user accepts.

## Estimate

| Step | Code | Tests |
|---|---|---|
| FormEditor (with the shared dialog and the model in the bridge) | about 500 lines | projection tests, one DOM test of the dialog, one browser journey |
| Workflow | about 300 lines | the same |

Two PRs, each with a rebuild of the Visual Builder app. These sizes are estimates from the React version
(258 lines for both editors, with the kit's components) and from Redwood's need for templates and chains.
