/* Header action (Phase 6): with `route` (YAML) it navigates in the app; otherwise it is dispatched APP-LEVEL — route '' + the App's serverSideType
 * (that is how Mateu exempts it from menu resolution) with the context's appState; the toasts
 * come out through the shell's own oj-sp-messages-toast. */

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

  class runMateuHeaderAction extends ActionChain {

    /**
     * @param {Object} context
     * @param {Object} params
     * @param {string} params.actionId
     * @param {string} [params.route]  a YAML header action's route (AppHeaderActionDto.route)
     * @param {string} [params.confirm] the question it asks first (AppHeaderActionDto.confirm)
     * @param {Array}  [params.menuItems] a dropdown's menu model (bridge headerActionsOf) …
     * @param {string} [params.value]   … and the picked item's value, resolved by the bridge
     */
    async run(context, { actionId, route, confirm, menuItems, value }) {
      const { $application, $page } = context;
      let label;

      // a pick in a dropdown (submenus, sections): the menu model names its action/route and question
      if (menuItems) {
        const pick = bridge.actionMenuChoiceOf(menuItems, value);
        if (!pick) return;
        ({ actionId, route, confirm, label } = pick);
      }

      // its own question before it runs; «No», ✕ or Esc run nothing
      if (confirm) {
        $page.variables.mateuHeaderConfirm = bridge.headerConfirmationOf($application.variables.mateuHeaderActions,
          actionId || route, label, confirm);
        const answer = bridge.awaitConfirmation();
        await Actions.callComponentMethod(context, { selector: '#mateuHeaderConfirm', method: 'open' });
        if (!(await answer)) return 'cancelled';
      }

      // the built-in sign-in's "Sign out" (bridge signIn.mjs): local, never sent to the server
      if (actionId === bridge.SIGN_OUT_ACTION) {
        await bridge.signOut();
        return 'ok';
      }

      // a header action (or a dropdown child — its oj-option value is actionId || route) that
      // declares a ROUTE navigates in-app instead of dispatching (bridge.headerActionRouteOf)
      const target = bridge.headerActionRouteOf($application.variables.mateuHeaderActions,
        actionId || route) || route || '';
      if (target) {
        await Actions.callChain(context, {
          chain: 'onMateuNavigate',
          params: { event: { detail: { currentId: target } } },
        });
        return 'ok';
      }
      if (!actionId) {
        return;
      }
      // a flow of the shell (or the app's catalogue) that WAITS: its steps run in the browser
      if (bridge.waitingShellFlowOf($application.variables.mateuRegistry, actionId)) {
        return Actions.callChain(context, { chain: 'runMateuMenuRules', params: { actionId } });
      }
      const base = bridge.mateuBase($application.constants.mateuBaseUrl);
      // a second press while the first is in flight sends nothing (the double-submit slot)
      const increment = await bridge.callAppHeaderAction(base, {
        route: '',
        actionId,
        componentState: {},
        serverSideType: $application.variables.mateuShellSST || undefined,
        appState: $application.variables.mateuAppState || {},
      });
      if (bridge.isDuplicateAnswer(increment)) return 'cancelled';
      const reg = bridge.reduceContexts($application.variables.mateuRegistry, increment);
      bridge.applyDomEffects(reg.effects, reg);
      $application.variables.mateuRegistry = reg;

      for (const toast of reg.effects.toasts) {
        $page.variables.messageToast = toast.text;
        await Actions.callComponentMethod(context, {
          selector: '#messageToast',
          method: 'open',
        });
      }
      // a path outside this mount (another @UI's) is a browser path, as on the web renderer
      const leaving = bridge.navigationLeavingMountOf(reg.effects.navigate, reg);
      if (leaving) {
        window.location.assign(leaving);
      } else if (reg.effects.navigate && reg.effects.navigate.route) {
        await Actions.callChain(context, {
          chain: 'onMateuNavigate',
          params: { event: { detail: { currentId: reg.effects.navigate.route } } },
        });
      }
      return bridge.answerOutcomeOf(increment);
    }
  }

  return runMateuHeaderAction;
});
