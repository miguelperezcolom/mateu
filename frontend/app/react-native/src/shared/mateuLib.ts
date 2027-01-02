/**
 * The ONE door to code shared with the web renderers (frontend/web/monorepo/libs/mateu): instead of
 * porting the static-bundle resolution rules and the client-side expander — ~1,200 lines that must
 * answer exactly as the web does (the #557 shell/content rule, route-parameter precedence, specs-mode
 * expansion) — the native renderer imports them.
 *
 * Only a platform-neutral closure is reachable from here: http/bundleResolver.ts, the expander
 * (expander/*), the action / field-type / business-component catalogues, the i18n helpers and the
 * interpreter of flows that wait (ui/flowSteps.ts with ui/expression.ts's evaluateCondition). Those
 * files import each other relatively with a `.ts` extension, import types with `import type` and use
 * no TS `enum` at runtime, so Metro (metro.config.js watches the folder) and `node --test` (type
 * stripping) both load them as they are. Keep it that way when editing them: a Lit / DOM / alias
 * import there breaks this app's build, and `src/shared/mateuLib.test.ts` catches it. (Their
 * type-only `@mateu/…` imports are erased at runtime; tsconfig.json maps them for `npm run typecheck`.)
 */
export {
  appShellOf,
  isBundleManifest,
  parseBundleManifest,
  queryOf,
  resolveLoad,
  rootIncrement,
  toSyncPath,
  type BundleManifest,
  type BundleState,
  type Localize,
} from '../../../../web/monorepo/libs/mateu/src/mateu/ui/infra/http/bundleResolver.ts';
export {
  conditionKeysOf,
  hasConditions,
  type ConditionFilter,
} from '../../../../web/monorepo/libs/mateu/src/mateu/ui/infra/ui/listingConditions.ts';
export { setActionCatalogue } from '../../../../web/monorepo/libs/mateu/src/mateu/ui/infra/ui/actionCatalogue.ts';
export { setFieldTypeCatalogue } from '../../../../web/monorepo/libs/mateu/src/mateu/ui/infra/expander/fieldTypes.ts';
export { setComponentCatalogue } from '../../../../web/monorepo/libs/mateu/src/mateu/ui/infra/http/componentCatalogue.ts';
export {
  mentionsI18n,
  pickLocale,
  translateDeep,
  type TranslationCatalogue,
} from '../../../../web/monorepo/libs/mateu/src/mateu/ui/infra/i18n/translations.ts';
export {
  initialLanguage,
  isWritten,
  languageName,
  mergeTranslations,
  multilingualConfigOf,
  preferredText,
  snapshotOf,
  textsOf,
  translateParameters,
  translationTargets,
  translationsOf,
  withText,
  type MultilingualConfig,
  type Texts,
} from '../../../../web/monorepo/libs/mateu/src/mateu/ui/infra/ui/multilingual.ts';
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
} from '../../../../web/monorepo/libs/mateu/src/mateu/ui/infra/ui/actionTree.ts';
export { chromeCatalogue } from '../../../../web/monorepo/libs/mateu/src/mateu/ui/infra/ui/chromeTexts.ts';
export {
  isActiveFor,
  mergeRemoteMenus,
  remoteMounts,
  withoutHidden,
  withPrefixesFromHome,
  type RemoteAnswer,
  type RemoteApp,
} from '../../../../web/monorepo/libs/mateu/src/mateu/ui/infra/ui/navTree.ts';
export {
  readsAsChange,
  trendArrow,
  trendLook,
  type TrendDirection,
  type TrendLook,
  type TrendTone,
} from '../../../../web/monorepo/libs/mateu/src/mateu/ui/infra/ui/trendLook.ts';
export { lookupCellValue } from '../../../../web/monorepo/libs/mateu/src/mateu/ui/infra/ui/lookupLabel.ts';
export {
  barGeometry,
  type BarGeometry,
  type BarTone,
} from '../../../../web/monorepo/libs/mateu/src/mateu/ui/infra/ui/barCell.ts';
export {
  FLOW_COMMAND,
  flowOfCommands,
  runFlow,
  type FlowData,
  type FlowHost,
  type FlowOutcome,
  type FlowRun,
  type FlowStep,
} from '../../../../web/monorepo/libs/mateu/src/mateu/ui/infra/ui/flowSteps.ts';
// a step's `when:` (flows that wait, 3.5): the web's own evaluator, so a condition decides the same
// on every renderer (conformance/client/flow-steps.json); rules keep core/expressions.ts
export { evaluateCondition } from '../../../../web/monorepo/libs/mateu/src/mateu/ui/infra/ui/expression.ts';
// what the cases of 3.13 added on the client (conformance/client: infinite-scrolling, hidden-sections,
// app-context-default, meter-unit), and the code viewer's lines and differences — pure files
export {
  codeItems,
  diffRows,
  linesOf,
  markOf,
  noteKeys,
  placedNotes,
  type CodeNoteLines,
  type CodeSide,
  type DiffRow,
  type PlacedNote,
} from '../../../../web/monorepo/libs/mateu/src/mateu/ui/infra/ui/codeText.ts';
export { isSectionEmptied } from '../../../../web/monorepo/libs/mateu/src/mateu/ui/infra/ui/hiddenSection.ts';
export { nextRowsPage } from '../../../../web/monorepo/libs/mateu/src/mateu/ui/infra/ui/infiniteRows.ts';
export { appContextDefaultsOf } from '../../../../web/monorepo/libs/mateu/src/mateu/ui/infra/ui/appContextDefaults.ts';
export { withUnit } from '../../../../web/monorepo/libs/mateu/src/mateu/ui/infra/ui/unitFormat.ts';
// what the cases added in Vaadin (3.13): the conversation's rules, what only looks like a tag, the
// page's values in a Markdown text and the columns of a planning board
export {
  followingStart,
  isConversation,
  isMessageBox,
  saysHeight,
  scrolledTo,
  shownMessages,
  type Following,
} from '../../../../web/monorepo/libs/mateu/src/mateu/ui/infra/ui/conversationModel.ts';
export { unknownTagsAsText } from '../../../../web/monorepo/libs/mateu/src/mateu/ui/infra/ui/tagsAsText.ts';
export { filledMarkdown } from '../../../../web/monorepo/libs/mateu/src/mateu/ui/infra/ui/markdownFill.ts';
export {
  planningAxis,
  stacked,
  type PlanningAxis,
  type PlanningWindow,
} from '../../../../web/monorepo/libs/mateu/src/mateu/ui/infra/ui/planningAxis.ts';
export { componentWithTexts } from '../../../../web/monorepo/libs/mateu/src/mateu/ui/infra/ui/componentTextProps.ts';
