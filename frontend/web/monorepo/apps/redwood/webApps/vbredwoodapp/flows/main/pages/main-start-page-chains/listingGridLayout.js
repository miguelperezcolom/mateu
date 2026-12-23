/* USER-SWITCHABLE RESULT VIEWS (CrudlDto.gridLayouts): the user picked another layout in the
 * listing's view switcher. The choice is remembered per route + listing (prefs.mjs, the same
 * localStorage entry as the web renderer) and the listing is re-projected from the registry in
 * memory — the same rows, no round trip to the server. */

define([
  'vb/action/actionChain',
  'resources/js/mateu-bridge',
], (
  ActionChain,
  bridge,
) => {
  'use strict';

  class listingGridLayout extends ActionChain {

    /**
     * @param {Object} context
     * @param {Object} params
     * @param {string} params.value        the layout picked (table | list | cards | masterDetail)
     * @param {string} params.updatedFrom  'internal' when the user picked it (a binding refresh is not a pick)
     */
    async run(context, { value, updatedFrom }) {
      const { $application } = context;
      if (updatedFrom && updatedFrom !== 'internal') return;
      const switcher = ($application.variables.mateuListing || {}).gridLayoutSwitcher;
      if (!switcher || !value || value === switcher.value) return;
      if (!switcher.options.some((o) => o.value === value)) return;
      bridge.writeGridLayout(switcher.scope, value, switcher.defaultLayout);
      const listing = bridge.listingOf($application.variables.mateuRegistry.contexts[bridge.HOST_ID]);
      $application.variables.mateuListing = listing;
      $application.variables.mateuListingRows = listing ? listing.rows : [];
      bridge.setListingTones(listing ? listing.rows : []);
    }
  }

  return listingGridLayout;
});
