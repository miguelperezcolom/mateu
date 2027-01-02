/* Input of a HOST display block (fluent FormField, e.g. the charge search box of the
 * check-out mode, or a field of a crud's form layout): the value goes to the draft
 * (runMateuAction merges it into componentState) and, IF the host declares @AutoSave, its
 * action is relaunched — oj-input's value-changed fires on blur/Enter, which acts as a natural debounce.
 * It used to always relaunch "buscarCargos" (the front office check-out's): any other
 * form posted that action on every field change. */

define([
  'vb/action/actionChain',
  'vb/action/actions',
  'resources/js/mateu-bridge',
], (
  ActionChain,
  Actions,
  bridge,
) => {
  'use strict';

  class hostInputChanged extends ActionChain {

    /**
     * @param {Object} context
     * @param {Object} params
     * @param {Object} params.event
     * @param {string} params.fieldId
     */
    async run(context, { event, fieldId, fromNested }) {
      const { $application, $page } = context;

      const detail = (event && event.detail) || {};
      if (detail.updatedFrom && detail.updatedFrom !== 'internal') {
        return;
      }
      if (bridge.selectDroppedItsValue(event)) {
        return;
      }
      if (!fieldId) {
        return;
      }
      // a field of a SURFACE of its own (an inline island, a MicroFrontend): the value goes to ITS
      // state and its own OnValueChange / @AutoSave run against it (bridge.surfaceFieldEditOf)
      const surfaceId = bridge.surfaceOfEvent(event);
      const edit = surfaceId ? bridge.surfaceFieldEditOf($application.variables.mateuRegistry, surfaceId, fieldId, detail.value) : null;
      if (edit) {
        $application.variables.mateuRegistry = edit.registry;
        if (edit.marksDirty) $application.variables.mateuDirty = true; // a level's edit is the page's (A2/A5)
        bridge.editTaken(event);
        if (edit.actionId) await Actions.callChain(context, { chain: 'runMateuSurfaceAction', params: { surfaceId, actionId: edit.actionId } });
        return;
      }
      // input of the merged ISLAND (fromNested, e.g. the document editor): its value
      // goes to the island's draft (runMateuIslandAction merges it into its componentState) and
      // does NOT relaunch the host's auto-save
      // one END of a date range (`<field>#from|to`): the field's value is the whole {from, to}
      const hostCtx = ($application.variables.mateuRegistry.contexts || {})[bridge.HOST_ID] || {};
      const range = bridge.rangeEditOf(fieldId, fromNested ? $page.variables.mateuIslandDraft : $page.variables.mateuDraft,
        hostCtx.state, detail.value);
      const value = range ? range.value : detail.value;
      if (range) fieldId = range.fieldId;
      if (fromNested) {
        // unsaved changes only where the island asks before it is left (Vaadin's rule, shellFlows.mjs)
        if (bridge.fieldEditLeavesUnsavedChanges($application.variables.mateuRegistry,
          { islandId: $application.variables.mateuIslandId })) {
          $application.variables.mateuDirty = true;
        }
        bridge.editTaken(event);
        const islandDraft = Object.assign({}, $page.variables.mateuIslandDraft);
        islandDraft[fieldId] = value;
        $page.variables.mateuIslandDraft = islandDraft;
        return;
      }
      const draft = Object.assign({}, $page.variables.mateuDraft);
      draft[fieldId] = value;
      $page.variables.mateuDraft = draft;
      // a form that asks before it is left (@ConfirmOnNavigationIfDirty, a crud's edit view) now
      // has unsaved changes: the menu, back, reload and its Cancel ask (Vaadin's rule, shellFlows.mjs)
      if (bridge.fieldEditLeavesUnsavedChanges($application.variables.mateuRegistry)) {
        $application.variables.mateuDirty = true;
      }
      bridge.editTaken(event);
      // @Trigger(OnValueChange): the changed field fires its action (the draft already carries the new
      // value, so the server recalculates with it —arrival + nights → departure— without saving)
      const vcHost = ($application.variables.mateuRegistry.contexts || {})[bridge.HOST_ID];
      const vcAction = bridge.valueChangeActionOf(vcHost, fieldId,
        Object.assign({}, (vcHost && vcHost.state) || {}, $page.variables.mateuDraft));
      if (vcAction) {
        await bridge.runValueChange(
          () => ($application.variables.mateuRegistry.contexts || {})[bridge.HOST_ID], vcAction,
          () => Actions.callChain(context, { chain: 'runMateuAction', params: { actionId: vcAction } }));
        return;
      }
      const host = ($application.variables.mateuRegistry.contexts || {})[bridge.HOST_ID];
      const auto = bridge.autoSaveOf(host);
      if (!auto) {
        return;
      }
      await Actions.callChain(context, {
        chain: 'runMateuAction',
        params: { actionId: auto.actionId },
      });
    }
  }

  return hostInputChanged;
});
