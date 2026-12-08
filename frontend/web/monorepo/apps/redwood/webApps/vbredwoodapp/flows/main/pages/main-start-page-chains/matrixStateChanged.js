/* A MatrixGrid's client state changed in the DOM (installMatrixGrids, poc/matrix.mjs): its selection
 * (`<id>_selection`, a seed — never dirty) or its batch edits (`<id>_edits`). It is written into the
 * context that owns the grid (an inline island, the top overlay or the host — matrixStateWriteOf),
 * so every later action of that context carries it; a batch edit marks unsaved changes where the
 * owner tracks them (the one rule). Nothing is repainted: the grid painted itself. */

define([
  'vb/action/actionChain',
  'resources/js/mateu-bridge',
], (
  ActionChain,
  bridge,
) => {
  'use strict';

  class matrixStateChanged extends ActionChain {

    /**
     * @param {Object} context
     * @param {Object} params
     * @param {string} params.surfaceId  the grid's surface ('' = the host's, or the overlay on top)
     * @param {string} params.key        `<id>_selection` | `<id>_edits`
     * @param {any} params.value
     * @param {boolean} params.dirty
     */
    async run(context, { surfaceId, key, value, dirty }) {
      const { $application } = context;
      const plan = bridge.matrixStateWriteOf($application.variables.mateuRegistry,
        { surfaceId: surfaceId || '', key, value, dirty: dirty === true || dirty === 'true' });
      if (plan.reg !== $application.variables.mateuRegistry) {
        $application.variables.mateuRegistry = plan.reg;
      }
      if (plan.pageDirty) {
        $application.variables.mateuDirty = true;
      }
    }
  }

  return matrixStateChanged;
});
