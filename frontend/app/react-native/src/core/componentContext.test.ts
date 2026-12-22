// What the view controller reads off a component (componentContext.ts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  innerRouteOf,
  onlyFields,
  nestedAppChromeOf,
  claimOnLoad,
  actionFlagsOf, actionTargetOf, appHomeOf, fieldErrorsOf, routeQueryOf, seedSearchFromRoute, namedEventOf, orchestratorOf,
  buttonActionClaimed, ownsAction, seedSearchDefaults, subscriptionParameters, toastOf, triggerPlanOf,
} from './componentContext.ts';

test('a button whose action nobody claims is inert, like the web (it answered 403 "not allowed")', () => {
  const base = { owned: ['save'], currentServerSideType: 'Page', target: 'Page', clientRunnable: false };
  // a YAML `{type: Button, label: Primary}` carries the label's echo "primary": nobody owns it
  assert.equal(buttonActionClaimed({ ...base, actionId: 'primary' }), false);
  assert.equal(buttonActionClaimed({ ...base, actionId: '' }), false);
  // the view advertises it
  assert.equal(buttonActionClaimed({ ...base, actionId: 'save' }), true);
  assert.equal(buttonActionClaimed({ ...base, owned: ['nested-form-action-*'], actionId: 'nested-form-action-x' }), true);
  // it bubbles to another owner (the crud orchestrator / the overlay's opener)
  assert.equal(buttonActionClaimed({ ...base, actionId: 'edit', target: 'Crud' }), true);
  // the page's flows / the app's action catalogue run it in the client
  assert.equal(buttonActionClaimed({ ...base, actionId: 'goHome', clientRunnable: true }), true);
});

test('action flags by id; id-less entries skipped; a non-array is no actions', () => {
  const f = actionFlagsOf([
    { id: 'save', validationRequired: true, bubble: true },
    { id: 'delete', rowsSelectedRequired: true, confirmationRequired: true },
    { id: 'export', sse: true, restAction: { source: { url: '/x' } } },
    { id: 'bad', restAction: 'nope' },
    { validationRequired: true },
  ]);
  assert.deepEqual(f.ids, ['save', 'delete', 'export', 'bad']);
  assert.deepEqual(f.validationRequired, { save: true, delete: false, export: false, bad: false });
  assert.deepEqual(f.rowsSelectedRequired, { save: false, delete: true, export: false, bad: false });
  assert.deepEqual(Object.keys(f.confirmation), ['delete']);
  assert.deepEqual(f.sse, { export: true });
  assert.deepEqual(f.bubble, { save: true, delete: false, export: false, bad: false });
  assert.deepEqual(f.restData, { export: { source: { url: '/x' } } });
  assert.deepEqual(actionFlagsOf(undefined).ids, []);
});

test('ownership: exact ids and prefix wildcards', () => {
  assert.equal(ownsAction(['save', 'nested-*'], 'save'), true);
  assert.equal(ownsAction(['save', 'nested-*'], 'nested-form-action-x'), true);
  assert.equal(ownsAction(['save'], 'edit'), false);
  assert.equal(ownsAction([], 'edit'), false);
});

test('the action target: the orchestrator under its route, else the navigation type, else own', () => {
  const base = { bubbles: true, currentServerSideType: 'Detail', currentRoute: '/crud/1', orchestratorServerSideType: 'Crud', orchestratorComponentRoute: '/crud', navigationServerSideType: 'Nav' };
  assert.equal(actionTargetOf(base), 'Crud');
  assert.equal(actionTargetOf({ ...base, currentRoute: '/other' }), 'Nav');
  assert.equal(actionTargetOf({ ...base, orchestratorServerSideType: 'Detail' }), 'Nav');
  assert.equal(actionTargetOf({ ...base, orchestratorServerSideType: '', navigationServerSideType: 'Detail' }), 'Detail');
  assert.equal(actionTargetOf({ ...base, bubbles: false }), 'Detail');
});

test('an orchestrator is named by componentRoute or _componentRoute plus a type', () => {
  assert.deepEqual(orchestratorOf({ serverSideType: 'C', initialData: { componentRoute: '/c' } }), { serverSideType: 'C', componentRoute: '/c' });
  assert.deepEqual(orchestratorOf({ serverSideType: 'C', initialData: { _componentRoute: '/d' } }), { serverSideType: 'C', componentRoute: '/d' });
  assert.equal(orchestratorOf({ serverSideType: 'C' }), null);
  assert.equal(orchestratorOf({ initialData: { componentRoute: '/c' } }), null);
});

test('the trigger plan: AutoSave defaults, custom-event subscriptions, the rest ignored', () => {
  const p = triggerPlanOf([
    { type: 'AutoSave' },
    { type: 'OnCustomEvent', eventName: 'saved', actionId: 'load', source: 'component', from: 'list' },
    { type: 'OnCustomEvent', eventName: 'x' },
    { type: 'OnLoad', actionId: 'search' },
  ]);
  assert.deepEqual(p.autoSave, { actionId: 'save', debounceMillis: 800 });
  assert.deepEqual(p.subscriptions, [{ eventName: 'saved', actionId: 'load', from: 'list', scope: 'COMPONENT' }]);
  assert.deepEqual(triggerPlanOf([{ type: 'autosave', actionId: 'draft', debounceMillis: 200 }]).autoSave, { actionId: 'draft', debounceMillis: 200 });
  assert.deepEqual(triggerPlanOf(undefined), { autoSave: null, subscriptions: [], valueChanges: [] });
});

test('OnValueChange: an edit of the named field (or any, when unnamed) runs the action whose condition holds', async () => {
  const { valueChangeActionsOf } = await import('./componentContext.ts');
  const { valueChanges } = triggerPlanOf([
    { type: 'OnValueChange', actionId: 'countryChanged', propertyName: 'country', condition: '' },
    { type: 'OnValueChange', actionId: 'recalculate', propertyName: 'quantity' },
    { type: 'OnValueChange', actionId: 'anyEdit' },
    { type: 'OnValueChange', actionId: 'onlyBig', propertyName: 'quantity', condition: 'state.quantity > 10' },
  ]);
  const holds = (c: string) => c !== 'state.quantity > 10';
  assert.deepEqual(valueChangeActionsOf(valueChanges, 'country', holds), ['countryChanged', 'anyEdit']);
  assert.deepEqual(valueChangeActionsOf(valueChanges, 'quantity', holds), ['recalculate', 'anyEdit']);
});

test('a subscription filters COMPONENT-scoped events by the emitter, passes the rest', () => {
  const sub = { eventName: 'e', actionId: 'a', from: 'list', scope: 'COMPONENT' };
  assert.equal(subscriptionParameters(sub, { __source: 'other' }), null);
  assert.deepEqual(subscriptionParameters(sub, { __source: 'list', id: 1 }), { __source: 'list', id: 1 });
  assert.deepEqual(subscriptionParameters({ ...sub, scope: 'DOCUMENT' }, { __source: 'other' }), { __source: 'other' });
  assert.deepEqual(subscriptionParameters({ ...sub, scope: 'DOCUMENT' }, 'text'), {});
  assert.deepEqual(subscriptionParameters({ ...sub, from: '' }, null), {});
});

test('field errors: first failure per field, the default message, summary text', () => {
  const errors = fieldErrorsOf(
    [{ fieldId: 'name', condition: 'no', message: 'Required' }, { fieldId: 'name', condition: 'no', message: 'Other' },
      { fieldId: 'age', condition: 'no' }, { fieldId: 'ok', condition: 'yes' }, { fieldId: 'nocond' }],
    (c) => c === 'yes',
  );
  assert.deepEqual(errors, { name: 'Required', age: 'Invalid value' });
});

test('named events: payload or detail, objects stamped with __source, others untouched', () => {
  assert.equal(namedEventOf(null, 'me'), null);
  assert.equal(namedEventOf({ payload: {} }, 'me'), null);
  assert.deepEqual(namedEventOf({ eventName: 'e', payload: { a: 1 } }, 'me'), { eventName: 'e', payload: { a: 1, __source: 'me' } });
  assert.deepEqual(namedEventOf({ eventName: 'e', detail: { a: 1 } }, ''), { eventName: 'e', payload: { a: 1 } });
  assert.deepEqual(namedEventOf({ eventName: 'e', payload: [1] }, 'me'), { eventName: 'e', payload: [1] });
  assert.deepEqual(namedEventOf({ eventName: 'e', payload: 'x' }, 'me'), { eventName: 'e', payload: 'x' });
  assert.deepEqual(namedEventOf({ eventName: 'e' }, 'me'), { eventName: 'e', payload: null });
});

test('an app home falls back to the app type; search defaults fill only what is missing', () => {
  assert.deepEqual(appHomeOf({ homeRoute: '/h', homeConsumedRoute: '', serverSideType: 'App' }), { route: '/h', consumedRoute: '', serverSideType: 'App' });
  assert.deepEqual(appHomeOf({ homeServerSideType: 'Home', serverSideType: 'App' }).serverSideType, 'Home');
  const s: Record<string, unknown> = { page: 2 };
  seedSearchDefaults(s);
  assert.deepEqual(s, { page: 2, size: 10, sort: [], searchText: '' });
});

test('messages as toasts: no text no toast, info default, undo with its label and parameters', () => {
  assert.equal(toastOf({ title: 'x' }), null);
  assert.deepEqual(toastOf({ text: 'Hi' }), { title: null, text: 'Hi', variant: 'info', duration: undefined, undo: undefined, actions: [], persistence: 'toast', key: null });
  // an older server: the legacy undo fields become the one action
  assert.deepEqual(toastOf({ text: 'Deleted', title: 'T', variant: 'warning', duration: 4000, undoActionId: 'restore', undoParameters: { id: 1 } }), {
    title: 'T', text: 'Deleted', variant: 'warning', duration: 4000, undo: { label: 'Undo', actionId: 'restore', parameters: { id: 1 } },
    actions: [{ label: 'Undo', actionId: 'restore', parameters: { id: 1 }, route: null, style: 'undo' }], persistence: 'toast', key: null,
  });
  assert.deepEqual(toastOf({ text: 'D', duration: -1, undoActionId: 'r', undoLabel: 'Revert' })!.undo, { label: 'Revert', actionId: 'r', parameters: {} });
});

test('message semantics: actions win over the legacy undo, persistence, key; an older error is sticky', () => {
  const t = toastOf({
    text: 'Saved', persistence: 'inbox', key: 'k1', undoActionId: 'legacy',
    actions: [{ label: 'Open', route: '/x' }, { style: 'undo', actionId: 'restore' }, { label: 'Nothing' }],
  })!;
  assert.deepEqual(t.actions.map((a) => a.label), ['Open', 'Undo'], 'an action with nowhere to go is dropped');
  assert.equal(t.undo!.actionId, 'restore', 'not the legacy field');
  assert.equal(t.persistence, 'inbox');
  assert.equal(t.key, 'k1');
  assert.equal(toastOf({ text: 'x', variant: 'error' })!.persistence, 'sticky');
  assert.equal(toastOf({ text: 'x', variant: 'error', persistence: 'toast' })!.persistence, 'toast');
});

test('a route\'s query seeds a listing\'s search, under what the user set', () => {
  assert.deepEqual(routeQueryOf('reservas?vista=LLEGADAS_HOY&page=2&q=ana%20b'), { vista: 'LLEGADAS_HOY', page: 2, searchText: 'ana b' });
  assert.deepEqual(routeQueryOf('reservas'), {});
  assert.deepEqual(routeQueryOf('x?page=-1&bad=%E0%A4%A&=v'), {});
  const s: Record<string, unknown> = { vista: 'IN_HOUSE' };
  seedSearchFromRoute(s, 'reservas?vista=LLEGADAS_HOY&hotel=MRU01');
  assert.deepEqual(s, { vista: 'IN_HOUSE', hotel: 'MRU01', page: 0, size: 10, sort: [], searchText: '' });
});

test('floating components: a Notification toasts, a Dialog/ConfirmDialog/Drawer opens as an overlay once something is on screen', async () => {
  const { floatingIntentOf, notificationToastOf } = await import('./componentContext.ts');
  const n = (type: string) => ({ type: 'ClientSide', metadata: { type } });
  assert.equal(floatingIntentOf('Replace', n('Notification'), true), 'toast');
  assert.equal(floatingIntentOf('Replace', n('ConfirmDialog'), true), 'overlay');
  assert.equal(floatingIntentOf('Add', n('Drawer'), false), 'overlay');
  // an ActionPanel an action answered with (a row's "Actions…", overlay) opens over the view; a page's own does not
  assert.equal(floatingIntentOf('Add', { type: 'ClientSide', metadata: { type: 'ActionPanel', overlay: true } }, true), 'overlay');
  assert.equal(floatingIntentOf('Replace', n('ActionPanel'), true), null);
  // a screen that IS a dialog (nothing on screen yet), or any other component, renders in place
  assert.equal(floatingIntentOf('Replace', n('Dialog'), false), null);
  assert.equal(floatingIntentOf('Replace', n('Form'), true), null);
  assert.equal(floatingIntentOf('Replace', { type: 'ServerSide', metadata: { type: 'Dialog' } }, true), null);
  assert.deepEqual(notificationToastOf({ title: 'Saved', text: 'All good', theme: 'error' }), { title: 'Saved', text: 'All good', variant: 'error', duration: undefined });
  assert.deepEqual(notificationToastOf({ title: 'Only a title' }), { title: null, text: 'Only a title', variant: 'info', duration: undefined });
});

// ── ActionDto fieldsToValidate / customEvent, OnLoad `times` (the web's rules) ──

test('actionFlagsOf: fieldsToValidate (comma list or array) and a customEvent', () => {
  const flags = actionFlagsOf([
    { id: 'checkEmail', validationRequired: true, fieldsToValidate: 'email, phone' },
    { id: 'pick', fieldsToValidate: ['a', '', 'b'] },
    { id: 'notify', customEvent: { eventName: 'room-picked', detail: { room: 12 } } },
    { id: 'plain' },
  ]);
  assert.deepEqual(flags.fieldsToValidate, { checkEmail: ['email', 'phone'], pick: ['a', 'b'] });
  assert.deepEqual(flags.customEvent, { notify: { eventName: 'room-picked', detail: { room: 12 } } });
});

test('onlyFields: a partial validation keeps the named fields only; none named = all', () => {
  const errors = { email: 'Cannot be empty', name: 'Cannot be empty' };
  assert.deepEqual(onlyFields(errors, ['email']), { email: 'Cannot be empty' });
  assert.deepEqual(onlyFields(errors, undefined), errors);
  assert.deepEqual(onlyFields(errors, []), errors);
});

test('claimOnLoad: once by default, `times` caps it, 0 = unlimited', () => {
  const fired = new Map<string, number>();
  assert.equal(claimOnLoad(fired, 'search', undefined), true);
  assert.equal(claimOnLoad(fired, 'search', undefined), false);
  assert.equal(claimOnLoad(fired, 'tick', 2), true);
  assert.equal(claimOnLoad(fired, 'tick', 2), true);
  assert.equal(claimOnLoad(fired, 'tick', 2), false);
  for (let i = 0; i < 5; i++) assert.equal(claimOnLoad(fired, 'poll', 0), true);
});

test('nestedAppChromeOf: a TABS app at a route of its own keeps its title and its entries as tabs', () => {
  const chrome = nestedAppChromeOf({
    type: 'App', variant: 'TABS', route: '/customers/7', title: 'Customer 7', serverSideType: 'Master',
    homeRoute: '/customers/7/orders', homeConsumedRoute: '/customers/7', homeServerSideType: 'Orders',
    menu: [
      { label: 'Customer orders', route: '/customers/7/orders', consumedRoute: '/customers/7', serverSideType: 'Master' },
      { label: 'Customer notes', route: '/customers/7/notes', consumedRoute: '/customers/7', serverSideType: 'Master' },
    ],
  });
  assert.equal(chrome?.title, 'Customer 7');
  assert.deepEqual(chrome?.tabs.map((t) => [t.label, t.serverSideType]), [['Customer orders', 'Orders'], ['Customer notes', 'Master']]);
  // the root shell, or another variant, draws nothing in the content
  assert.equal(nestedAppChromeOf({ variant: 'TABS', route: '' }), null);
  assert.equal(nestedAppChromeOf({ variant: 'MENU_ON_TOP', route: '/x' }), null);
});

test('a mediator state naming a record is its home under the consumed route, with the home markers', () => {
  assert.equal(innerRouteOf({ _route: '/s03' }, '/sideways', '/sideways'), '/sideways/s03')
  assert.equal(innerRouteOf({ _route: '/g1' }, '/guests?_embeddedMediator=1', '/guests'), '/guests/g1?_embeddedMediator=1')
  assert.equal(innerRouteOf({ _route: 'list' }, '/sideways', '/sideways'), '')
  assert.equal(innerRouteOf({ _route: '' }, '/sideways', '/sideways'), '')
  assert.equal(innerRouteOf({}, '/sideways', '/sideways'), '')
})
