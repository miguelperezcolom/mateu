/* A menu leaf that RUNS rules (RuleLink) instead of naming a route — reached through
 * onMateuNavigate, where every menu surface (subheader, drawer, topbar, cards) lands. */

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

  class runMateuMenuRules extends ActionChain {

    /**
     * A rule leaf of the menu: a RunAction naming one of the shell's FLOWS runs its lowered
     * commands here, with no server round-trip (bridge.menuRulePlanOf reduces them like any
     * increment); a RunAction the shell declares no flow for is dispatched app-level, as a
     * header action is. The menu selection goes back to the screen that is on display unless
     * the flow navigates somewhere else.
     */
    async run(context, { ruleId, actionId }) {
      const { $application } = context;
      const before = $application.variables.mateuRegistry;
      const previousNav = $application.variables.mateuSelectedNavId;
      // (a header action that names a flow of the shell comes here with its id: runMateuHeaderAction)
      const rules = actionId ? [{ action: 'RunAction', actionId }]
        : bridge.menuRulesOf(((before && before.shell) || {}).menu, ruleId);
      const plan = bridge.menuRulePlanOf(before, rules);
      let left = await this.applyPlan(context, plan);
      let outcome = 'ok';
      for (const flowId of left ? [] : plan.flows) {
        // a flow that WAITS: each step is a plan of its own, applied before the next one is read
        const reg = () => $application.variables.mateuRegistry;
        const flowOf = (id) => bridge.flowOfCommands(bridge.shellFlowOf(reg().shell, id) || undefined);
        outcome = await bridge.runWaitingFlow({
          flow: flowOf(flowId), id: flowId, shell: true, flowOf,
          vars: $application.variables,
          scope: () => bridge.shellFlowScopeOf($application.variables),
          applyIncrement: async (increment) => {
            left = (await this.applyPlan(context, bridge.shellStepPlanOf(reg(), increment.commands))) || left;
          },
          runAction: (id) => Actions.callChain(context, { chain: 'runMateuHeaderAction', params: { actionId: id } }),
          notify: (toast) => Actions.fireNotificationEvent(context, bridge.bannerNotificationOf(toast)),
        });
        if (left) break;
      }
      if (!left) $application.variables.mateuSelectedNavId = previousNav;
      return outcome;
    }

    /** What a plan says, done; true when it navigated to another screen of the app. */
    async applyPlan(context, plan) {
      const { $application } = context;
      $application.variables.mateuRegistry = plan.reg;
      if (plan.dirty !== null) {
        $application.variables.mateuDirty = plan.dirty;
      }
      // the bus events of the flow → the OnCustomEvent triggers of the screen on display, run by
      // the CONTENT page (its chain lives there: same route as the error band's Retry)
      const host = plan.reg && plan.reg.contexts && plan.reg.contexts[bridge.HOST_ID];
      for (const busEvent of plan.events) {
        for (const triggered of bridge.eventTriggersOf(host, busEvent.name)) {
          await Actions.fireEvent(context, {
            name: 'application:mateuRetryAction',
            payload: { actionId: triggered, parameters: busEvent.detail || {} },
          });
        }
      }
      for (const serverAction of plan.serverActions) {
        await Actions.callChain(context, { chain: 'runMateuHeaderAction', params: { actionId: serverAction } });
      }
      if (plan.navigate && plan.navigate.url) {
        window.open(plan.navigate.url, '_blank', 'noopener');
      } else if (plan.navigate && plan.navigate.route) {
        await Actions.callChain(context, {
          chain: 'onMateuNavigate',
          params: { event: { route: plan.navigate.route }, force: true },
        });
        return true;
      }
      return false;
    }

  }

  return runMateuMenuRules;
});
