import { test } from 'node:test';
import assert from 'node:assert/strict';
import { overlayExit } from './overlayExit.ts';
import { MateuSession } from './MateuSession.ts';

function setUp(answer: boolean) {
  const session = new MateuSession('http://x', 's');
  const asked: number[] = [];
  session.confirmDiscard = async () => { asked.push(1); return answer; };
  const page = {}, lower = {}, top = {};
  const closed: string[] = [];
  const exit = overlayExit<string>({
    session,
    contentOf: (id) => ({ lower, top } as Record<string, unknown>)[id],
    close: (id) => closed.push(id),
  });
  return { session, asked, closed, exit, page, lower, top };
}

test('an overlay with unsaved text asks, and stays open on Stay', async () => {
  const s = setUp(false);
  s.session.noteDirty(s.top, true);
  assert.equal(await s.exit.leave('top'), false);
  assert.deepEqual([s.asked.length, s.closed], [1, []]);
});

test('Discard closes it; one without edits closes without asking', async () => {
  const s = setUp(true);
  s.session.noteDirty(s.top, true);
  assert.equal(await s.exit.leave('top'), true);
  s.session.noteDirty(s.top, false);
  assert.equal(await s.exit.leave('top'), true);
  assert.deepEqual([s.asked.length, s.closed], [1, ['top', 'top']]);
});

test('only the edits of the overlay being left count, its islands included', async () => {
  const s = setUp(false);
  s.session.noteDirty(s.page, true);
  s.session.noteDirty(s.lower, true);
  assert.equal(await s.exit.leave('top'), true);
  assert.equal(s.asked.length, 0);
  s.session.noteDirty({ hostView: { hostView: s.top } }, true);
  assert.equal(await s.exit.leave('top'), false);
  assert.equal(s.asked.length, 1);
});

test('what the focused control had not handed over yet counts', async () => {
  const session = new MateuSession('http://x', 's');
  const view = {};
  let asked = 0;
  session.confirmDiscard = async () => { asked++; return false; };
  const exit = overlayExit<string>({ session, contentOf: () => view, close: () => assert.fail('closed'), commitFocused: async () => session.noteDirty(view, true) });
  assert.equal(await exit.leave('top'), false);
  assert.equal(asked, 1);
});

test('a second Escape while the question is open does nothing', async () => {
  const session = new MateuSession('http://x', 's');
  const view = {};
  session.noteDirty(view, true);
  let asked = 0;
  let answer: (v: boolean) => void = () => {};
  session.confirmDiscard = () => { asked++; return new Promise((r) => { answer = r; }); };
  let closed = 0;
  const exit = overlayExit<string>({ session, contentOf: () => view, close: () => { closed++; } });
  const first = exit.leave('top');
  assert.equal(await exit.leave('top'), false);
  answer(true);
  assert.equal(await first, true);
  assert.deepEqual([asked, closed], [1, 1]);
});
