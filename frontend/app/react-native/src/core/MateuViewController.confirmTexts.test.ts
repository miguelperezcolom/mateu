// `confirmationTexts` with `${state.x}`: the question says the values, not the template (the web's
// confirmationTexts.interpolation.dom.test.ts).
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

test('the question of an action says the values of the page', async () => {
  const session = new MateuSession('http://srv', 'sid');
  const asked: any[] = [];
  session.confirmAction = async (texts: any) => { asked.push(texts); return false; };
  const page = { fragments: [{ targetComponentId: 'ux_main', action: 'Replace', state: { fee: '40 EUR', name: 'LB-1' },
    component: { type: 'ServerSide', id: 'c1', route: '/b', serverSideType: 'x.Form', children: [{ type: 'ClientSide', metadata: { type: 'Form' } }], actions: [{
      id: 'cancelBooking', confirmationRequired: true,
      confirmationTexts: { title: 'Cancel ${state.name}', message: 'It costs ${state.fee}.', confirmationText: 'Pay ${state.fee}', denialText: 'Keep ${state.name}' },
    }] } }] };
  const answer = () => Promise.resolve(page);
  (session as any).api = { baseUrl: 'http://srv', initialLoad: answer, navigate: answer, runAction: answer };
  const c = new MateuViewController(session);
  await c.initialLoad('/b');
  await c.runActionOutcome('cancelBooking');
  assert.equal(asked[0].header, 'Cancel LB-1');
  assert.equal(asked[0].message, 'It costs 40 EUR.');
  assert.equal(asked[0].confirmationText, 'Pay 40 EUR');
  assert.equal(asked[0].denialText, 'Keep LB-1');
});
