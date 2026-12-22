/* A click (or Enter) anywhere on a row of a list inside the page's content — a list in a tab —
 * opens it, as on Vaadin: the row's own link (its first column that opens a record) is followed.
 * A click on the link itself, a button or the selection box does what it already does.
 */

define([
  'vb/action/actionChain',
  'resources/js/mateu-bridge',
], (
  ActionChain,
  bridge,
) => {
  'use strict';

  class gridRowOpened extends ActionChain {

    /**
     * @param {Object} context
     * @param {Object} params
     * @param {Event} params.event  the oj-table's ojRowAction
     */
    async run(context, { event }) {
      bridge.openRowByItsLink(event);
    }
  }

  return gridRowOpened;
});
