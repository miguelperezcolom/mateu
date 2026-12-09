/* A QUICK filter's inline input (FormFieldDto.mainFilter, listingControls.mjs): a committed value
 * is kept in the applied filter values — the Search button runs the search —, and Enter in a text
 * input searches at once with what is typed (read from the input itself: the keydown may arrive
 * before the value is committed). */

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

  class quickFilterChanged extends ActionChain {

    /**
     * @param {Object} context
     * @param {Object} params
     * @param {Object} params.event  valueChanged of the input, or its keydown
     */
    async run(context, { event }) {
      const { $application } = context;
      if (!event) return;
      const holder = event.target && event.target.closest ? event.target.closest('[data-quick-key]') : null;
      const key = holder && holder.dataset ? holder.dataset.quickKey : '';
      if (!key) return;
      const enter = event.type === 'keydown';
      if (enter && event.key !== 'Enter') return;
      const detail = event.detail || {};
      // a programmatic change (the binding painting the applied value) is not the user's
      if (!enter && detail.updatedFrom && detail.updatedFrom !== 'internal') return;
      const value = enter ? (event.target.value == null ? '' : String(event.target.value)) : detail.value;
      $application.variables.mateuFilterValues = bridge.withQuickFilterEdit($application.variables.mateuFilterValues, key, value);
      if (!enter) return;
      await Actions.callChain(context, {
        chain: 'runMateuSearch',
        params: { searchText: $application.variables.mateuLastSearchText || '' },
      });
    }
  }

  return quickFilterChanged;
});
