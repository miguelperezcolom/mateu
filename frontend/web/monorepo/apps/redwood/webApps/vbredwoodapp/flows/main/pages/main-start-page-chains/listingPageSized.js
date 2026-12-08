/* The pager's page-size picker (listingControls.mjs): the user's pick wins over the listing's
 * declared default — the listing is searched again from its first page at that size, and the URL
 * names the size (only when it is not the default). */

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

  class listingPageSized extends ActionChain {

    /**
     * @param {Object} context
     * @param {Object} params
     * @param {Object} params.event  valueChanged of the oj-select-one
     */
    async run(context, { event }) {
      const { $application } = context;
      const detail = (event && event.detail) || {};
      if (detail.updatedFrom && detail.updatedFrom !== 'internal') return;
      const listing = $application.variables.mateuListing;
      if (!listing || Number(detail.value) === bridge.listingSearchSizeOf(listing)) return;
      bridge.pickListingPageSize(detail.value);
      await Actions.callChain(context, {
        chain: 'runMateuSearch',
        params: { searchText: $application.variables.mateuLastSearchText || '' },
      });
    }
  }

  return listingPageSized;
});
