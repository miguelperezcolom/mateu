/* A section of a MasterDetailView chosen on its tab bar (mateuPageHeader.sectionTabs): it runs the
 * section's action, as its toolbar button did. The bar then shows the section that is really on
 * screen (a pick that was refused, or cancelled over unsaved changes, goes back) and keeps the focus. */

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

  class sectionTabSelected extends ActionChain {

    /**
     * @param {Object} context
     * @param {Object} params
     * @param {Object} params.event  selection-changed ({detail: {value, updatedFrom}})
     */
    async run(context, { event }) {
      const { $application } = context;
      const now = () => ($application.variables.mateuPageHeader || {}).sectionTabs;
      const tab = bridge.sectionTabPickedOf(now(), event && event.detail);
      if (!tab) return;
      try {
        await Actions.callChain(context, { chain: 'dispatchHostBlockAction', params: { actionId: tab.actionId, route: tab.route } });
      } finally {
        bridge.settleSectionTabs(now);
      }
    }
  }

  return sectionTabSelected;
});
