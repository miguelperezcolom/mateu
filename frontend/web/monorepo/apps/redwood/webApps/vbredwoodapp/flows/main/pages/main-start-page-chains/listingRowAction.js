/* Listing ROW action (ColumnActionGroup): dispatches action-on-row-<method> with the
 * row — its id and the whole row in `_clickedRow`, as Vaadin does — and Listing.handleActionOnRow
 * invokes the method on the server; the refresh arrives through the bus (dispatchEvent + @Trigger
 * OnCustomEvent → search). */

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

  class listingRowAction extends ActionChain {

    /**
     * @param {Object} context
     * @param {Object} params
     * @param {string} params.methodName  method announced in the ColumnAction
     * @param {string} params.rowId       id of the row
     * @param {string} params.rowKey      key of the row in the table (_rowNumber)
     * @param {string} params.confirm     the question its button asks first (ColumnAction.confirm)
     * @param {Object} params.menuEvent   a pick in the row's ⋮ menu (ojMenuAction): the menu button
     *                                    names the row and column, the bridge resolves the item
     */
    async run(context, { methodName, rowId, rowKey, confirm, menuEvent }) {
      const rows = context.$application.variables.mateuListingRows || [];
      if (menuEvent) {
        const holder = menuEvent.target && menuEvent.target.closest ? menuEvent.target.closest('[data-row-key]') : null;
        const value = menuEvent.detail && menuEvent.detail.selectedValue;
        const pick = holder ? bridge.rowActionChoiceOf(rows, holder.dataset.rowKey, holder.dataset.column, value) : null;
        if (!pick) return;
        ({ methodName, confirm } = pick);
        rowKey = holder.dataset.rowKey;
        rowId = pick.rowId;
      }
      if (!methodName) {
        return;
      }
      // its own question (`confirm`) before anything leaves; «No», ✕ or Esc send nothing
      if (confirm) {
        context.$page.variables.mateuConfirm = bridge.rowConfirmationOf(context.$application.variables.mateuRegistry,
          'action-on-row-' + methodName, rows.find((r) => String(r._rowNumber) === String(rowKey)), confirm);
        const answer = bridge.awaitConfirmation();
        await Actions.callComponentMethod(context, { selector: '#mateuConfirm', method: 'open' });
        if (!(await answer)) return;
      }
      const row = rows.find((r) => String(r._rowNumber) === String(rowKey))
        || rows.find((r) => r.id != null && String(r.id) === String(rowId));
      const parameters = { id: rowId };
      if (row) {
        parameters._clickedRow = row;
      }
      await Actions.callChain(context, {
        chain: 'runMateuAction',
        params: {
          actionId: 'action-on-row-' + methodName,
          parameters,
        },
      });
    }
  }

  return listingRowAction;
});
