// A server message naming fields (`Message.invalid`): each says it in its place, and the toast
// lists them with their labels, as on the web (libs/mateu mateu-component.refused.test.ts).
import { mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { stubNativePackages } from '../../scripts/test/native-packages.mjs';

stubNativePackages(['react-native', 'expo-web-browser', 'expo-file-system']);
mock.module('react-native', {
  namedExports: {
    Platform: { OS: 'ios' },
    AccessibilityInfo: { announceForAccessibility: () => {}, announceForAccessibilityWithOptions: () => {} },
    Share: { share: async () => {} },
    Linking: {},
  },
});
mock.module('expo-web-browser', { namedExports: { openBrowserAsync: async () => {} } });
mock.module('expo-file-system', { namedExports: { File: class {}, Paths: { cache: '/cache' } } });

const { MateuViewController } = await import('./MateuViewController.ts');
const { MateuSession } = await import('./MateuSession.ts');

type Json = Record<string, any>;

const field = (fieldId: string, label: string) => ({ type: 'ClientSide', id: fieldId, metadata: { type: 'FormField', fieldId, label, dataType: 'string' }, children: [] });
const page = (children: Json[] = [field('email', 'Email'), field('name', 'Name')]) => ({
  fragments: [{ targetComponentId: 'ux_main', action: 'Replace', state: { email: 'a@b.c', name: 'Ana' },
    component: { type: 'ServerSide', id: 'c1', route: '/f', serverSideType: 'x.Form', children, actions: [{ id: 'save' }] } }],
});
const says = (fieldErrors: Json, more: Json = {}) => ({ messages: [{ variant: 'error', title: '', text: Object.values(fieldErrors).join('\n'), fieldErrors, ...more }] });

async function mounted(answers: Json[]) {
  const session = new MateuSession('http://srv', 'sid');
  const notes: Json[] = [];
  const calls: Json[] = [];
  const next = () => Promise.resolve(answers.shift() ?? {});
  (session as any).api = { baseUrl: 'http://srv', initialLoad: next, navigate: next, runAction: (rq: Json) => { calls.push(rq); return next(); } };
  session.notify = (title, text, variant) => notes.push({ title, text, variant });
  const c = new MateuViewController(session);
  await c.initialLoad('/f');
  return { c, notes, calls };
}

test('each field says it in its place and the toast lists them with their labels', async () => {
  const { c, notes } = await mounted([page(), says({ email: 'Already used' })]);
  await c.runAction('save');
  assert.deepEqual(c.fieldErrors, { email: 'Already used' });
  assert.equal(notes.length, 1);
  assert.equal(notes[0].text, '• Email: Already used');
});

test('what the message says besides is said too', async () => {
  const { c, notes } = await mounted([page(), says({ email: 'Already used' }, { title: 'Not saved', text: 'Somebody was quicker' })]);
  await c.runAction('save');
  assert.equal(notes[0].title, 'Not saved');
  assert.equal(notes[0].text, 'Somebody was quicker\n• Email: Already used');
});

test('each lasts until its field is edited, and none keeps the form from being sent again', async () => {
  const { c, calls } = await mounted([page(), says({ email: 'Already used', name: 'Too common' }), {}]);
  await c.runAction('save');
  c.putState('name', 'Anabel');
  assert.deepEqual(c.fieldErrors, { email: 'Already used' });
  await c.runAction('save');
  assert.equal(calls.length, 2);
  assert.deepEqual(c.fieldErrors, {});
});

test('with no form to say it in it is a toast like any other', async () => {
  const { c, notes } = await mounted([page([]), says({ email: 'Already used' })]);
  await c.runAction('save');
  assert.equal(notes[0].text, 'Already used');
});

test('a part of a stream keeps the version of the screen it is drawn on, for who asks for it', async () => {
  for (const keeps of [false, true]) {
    const { c } = await mounted([page()]);
    const stream = page();
    stream.fragments[0].component = undefined as never;
    stream.fragments[0].state = { email: 'z@b.c', name: 'Ana' };
    (c as any).actionSse = { save: true };
    (c as any).session.api.runActionStream = async (_: unknown, on: (i: Json) => void) => on(stream);
    c.keepsPlaceOnStream = keeps;
    const before = c.rendered.version;
    await c.runAction('save');
    assert.equal(c.rendered.state['email'], 'z@b.c');
    assert.equal(c.rendered.version === before, keeps);
  }
});
