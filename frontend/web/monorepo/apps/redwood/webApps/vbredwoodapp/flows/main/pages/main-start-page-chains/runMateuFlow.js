/* A declared flow that WAITS for its actions (Mateu 3.5: `onSuccess`, `onError`, `when`), run step by
 * step. The steps' order, branches and limits are the bridge's (runWaitingFlow, core/flowSteps.mjs);
 * this chain gives it what only a chain can do: run an action the way its button would (its
 * validation, its confirmation, its messages) and apply a step's command through runMateuAction. */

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

  const OWNER_CHAINS = { island: 'runMateuIslandAction', nested: 'runMateuNestedAction', surface: 'runMateuSurfaceAction' };

  class runMateuFlow extends ActionChain {

    /**
     * @param {Object} context
     * @param {Object} params
     * @param {string} params.actionId    the flow's id
     * @param {Object} params.parameters  the click's, read by the steps on top of the state
     * @param {string} params.surfaceId   the island or surface that declares it (absent: the page or its drawer)
     * @param {string} params.owner       'island' | 'nested' | 'surface' (absent: the page)
     * @param {string} params.within      the flow it is part of, when a step of another one set it off
     * @returns {'ok'|'error'|'cancelled'} how it ended
     */
    async run(context, { actionId, parameters, surfaceId, owner, within }) {
      const { $application, $page } = context;
      const flow = bridge.declaredFlowOf($application.variables.mateuRegistry, actionId, surfaceId);
      if (!flow) return undefined;
      let seed = {};
      const seeds = { island: $application.variables.mateuIslandSeed, nested: $application.variables.mateuNestedSeed };
      try { seed = JSON.parse(seeds[owner] || '{}'); } catch (ignored) { /* no seed */ }
      return bridge.runWaitingFlow({
        flow, id: actionId, surfaceId, seed, parameters, within,
        vars: $application.variables,
        page: $page.variables,
        applyIncrement: (increment, run) => Actions.callChain(context, {
          chain: 'runMateuAction', params: { actionId: bridge.FLOW_STEP_ACTION, increment, within: run },
        }),
        runAction: (id, params, run) => Actions.callChain(context, {
          chain: OWNER_CHAINS[owner] || 'runMateuAction',
          params: { surfaceId, actionId: id, parameters: params || {}, within: run },
        }),
        notify: (toast) => Actions.fireNotificationEvent(context, bridge.bannerNotificationOf(toast)),
      });
    }
  }

  return runMateuFlow;
});
