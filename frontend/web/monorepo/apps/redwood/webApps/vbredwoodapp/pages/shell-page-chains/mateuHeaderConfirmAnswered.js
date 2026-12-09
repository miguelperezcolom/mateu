/* The answer to a header action's question (#mateuHeaderConfirm): resolves the awaitConfirmation
 * runMateuHeaderAction is waiting on; ✕ / Esc arrive as a «no» while the dialog closes. */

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

  class mateuHeaderConfirmAnswered extends ActionChain {

    /**
     * @param {Object} context
     * @param {Object} params
     * @param {boolean} params.confirmed  true = run the action
     * @param {boolean} params.closing    the dialog is already closing (✕ / Esc)
     */
    async run(context, { confirmed, closing }) {
      bridge.answerConfirmation(!!confirmed);
      if (!closing) {
        // the close fires ojBeforeClose, which arrives here as a «no»: already answered, it does nothing
        await Actions.callComponentMethod(context, { selector: '#mateuHeaderConfirm', method: 'close' });
      }
    }
  }

  return mateuHeaderConfirmAnswered;
});
