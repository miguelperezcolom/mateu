/**
 * Hierarchical actions on the React Native core (the native app and the React web renderers: Primer,
 * UI5, SLDS): the rules are libs/mateu's `infra/ui/actionTree.ts`, the reference, reached through
 * src/shared/mateuLib.ts — one copy, pinned by `conformance/client/action-enablement.json`.
 */
export {
  actionState,
  countedLabel,
  MAX_MENU_DEPTH,
  menuEntries,
  overflowSplit,
  selectionOf,
  type ActionNode,
  type ActionScope,
  type ActionState,
  type MenuEntry,
} from '../shared/mateuLib.ts';
