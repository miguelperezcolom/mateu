/* The selection box of a CARD of a listing nested in a page's content (gridLayout cards / list with
 * row selection): what is ticked travels with that listing's toolbar actions as
 * crud_selected_items, like the marked rows of its table (nestedListingSelected). */

define([
  'vb/action/actionChain',
  'resources/js/mateu-bridge',
], (
  ActionChain,
  bridge,
) => {
  'use strict';

  class nestedCardSelected extends ActionChain {

    /**
     * @param {Object} context
     * @param {Object} params
     * @param {Event} params.event  the oj-checkboxset's valueChanged
     */
    async run(context, { event }) {
      const box = event && event.target;
      const detail = (event && event.detail) || {};
      // the binding (re)stamping the card's value is not a selection
      if (!box || !box.dataset || (detail.updatedFrom && detail.updatedFrom !== 'internal')) {
        return;
      }
      const key = box.dataset.nestedKey;
      bridge.toggleNestedSelection(key, box.dataset.rowKey, Array.isArray(detail.value) && detail.value.length > 0);
      // Delete and the other buttons that need marked rows follow them
      const listing = box.closest('.mateu-nested-listing');
      const cards = listing && listing.querySelector('.mateu-nested-cards');
      bridge.gateNestedToolbar(cards && { parentElement: listing }, key);
    }
  }

  return nestedCardSelected;
});
