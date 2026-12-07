/* The quick filters' Clear (listingControls.mjs): the bar's clear-all — the quick filters, the
 * panel's filters and the free text go, and the listing is searched again from its first page. */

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

  class quickFiltersCleared extends ActionChain {

    async run(context) {
      const { $application } = context;
      $application.variables.mateuFilterValues = {};
      $application.variables.mateuLastSearchText = '';
      // the smart search's chips go too (its config is a projection of filters × values × text)
      $application.variables.mateuSmartFilters = await bridge.smartFiltersOf(
        (($application.variables.mateuListing || {}).filters) || [], {}, '');
      await Actions.callChain(context, { chain: 'runMateuSearch', params: { searchText: '' } });
    }
  }

  return quickFiltersCleared;
});
