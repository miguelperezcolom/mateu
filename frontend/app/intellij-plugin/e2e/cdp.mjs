// The embedded editors' pages, read over the Chromium DevTools protocol that JCEF opens (-Dide.browser.jcef.debug.port).
// Adapted from the Modux harness (miguelperezcolom/modux, intellij-plugin/e2e/where.mjs).
//
//   node cdp.mjs <container> <host-tag> count            pages that hold a <host-tag> element (= graphical editors open)
//   node cdp.mjs <container> <host-tag> eval '<js>'      the value of <js> in that page; $all(css) / $one(css) search
//                                                        through open shadow roots
//   node cdp.mjs <container> <host-tag> where '<js>'     <js> gives a viewport point [x, y] (or an element: its centre);
//                                                        prints where that point is on the SCREEN, for xdotool
//
// A page is drawn off-screen and does not know where it is on the screen, so `where` moves the real mouse over a grid
// of screen points until the page sees one, and takes the offset from that. With several pages holding <host-tag>
// (hidden tabs keep theirs), the visible one is used.
import { execFileSync } from 'node:child_process';

const [container, tag, command, expression] = process.argv.slice(2);
const port = process.env.E2E_DEVTOOLS_PORT || '9333';
const host = process.env.E2E_DEVTOOLS_HOST || '127.0.0.1';
const HELPERS = `
  const $all = (css, root = document, out = []) => {
    root.querySelectorAll(css).forEach((e) => out.push(e));
    root.querySelectorAll('*').forEach((e) => e.shadowRoot && $all(css, e.shadowRoot, out));
    return out;
  };
  const $one = (css) => $all(css)[0] ?? null;`;

async function pages() {
  try {
    const list = await (await fetch(`http://${host}:${port}/json`, { signal: AbortSignal.timeout(3000) })).json();
    return list.filter((p) => p.type === 'page' && p.webSocketDebuggerUrl);
  } catch (e) {
    process.stderr.write(`no DevTools at http://${host}:${port}/json (${e.cause?.code ?? e.message})\n`);
    return [];
  }
}

async function connect(page) {
  const ws = new WebSocket(page.webSocketDebuggerUrl.replace(/ws:\/\/[^/]+/, `ws://${host}:${port}`));
  await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
  let next = 0;
  const run = (js) => new Promise((ok, no) => {
    const id = ++next;
    const listener = (msg) => {
      const data = JSON.parse(msg.data);
      if (data.id !== id) return;
      ws.removeEventListener('message', listener);
      if (data.result?.exceptionDetails) no(new Error(JSON.stringify(data.result.exceptionDetails)));
      else ok(data.result?.result?.value);
    };
    ws.addEventListener('message', listener);
    ws.send(JSON.stringify({ id, method: 'Runtime.evaluate',
      params: { expression: `(() => { ${HELPERS}\n return (${js}); })()`, returnByValue: true, awaitPromise: true } }));
  });
  return { run, close: () => ws.close() };
}

/** The pages holding <tag>, visible ones first. */
async function editors() {
  const found = [];
  for (const page of await pages()) {
    let c;
    try {
      c = await connect(page);
      const state = await c.run(`document.querySelector(${JSON.stringify(tag)}) ? document.visibilityState : null`);
      if (state) found.push({ c, visible: state === 'visible' }); else c.close();
    } catch {
      c?.close();
    }
  }
  return found.sort((a, b) => b.visible - a.visible);
}

const mouse = (x, y) => execFileSync('docker', ['exec', '-e', 'DISPLAY=:99', container, 'xdotool', 'mousemove', String(x), String(y)]);

const found = await editors();
try {
  if (command === 'count') {
    console.log(found.length);
  } else if (!found.length) {
    console.error(`no page holds <${tag}>`);
    process.exit(2);
  } else if (command === 'eval') {
    console.log(JSON.stringify(await found[0].c.run(expression)));
  } else if (command === 'where') {
    const { run } = found[0].c;
    const target = await run(`(() => { const t = (${expression});
      if (!t) return null;
      if (Array.isArray(t)) return t;
      t.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
      const b = t.getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; })()`);
    if (!target) { console.error(`nothing found for ${expression}`); process.exit(2); }
    await run(`(window.__e2eSeen = null, window.__e2eHooked ||= (addEventListener('mousemove', (e) => { window.__e2eSeen = [e.clientX, e.clientY]; }, true), true), 1)`);
    let offset = null;
    // the editor area first (the right half of the screen, where the split editors put their pages), then the rest
    const xs = [1100, 1300, 900, 1500, 700, 500, 300, 100];
    const ys = [400, 600, 250, 800, 950, 120];
    search: for (const y of ys) for (const x of xs) {
      mouse(x, y); mouse(x + 1, y + 1);
      await new Promise((ok) => setTimeout(ok, 150));
      const seen = await run('window.__e2eSeen');
      if (seen) { offset = [x + 1 - seen[0], y + 1 - seen[1]]; break search; }
    }
    if (!offset) { console.error('the page saw none of the mouse moves: is its tab visible?'); process.exit(3); }
    console.log(Math.round(offset[0] + target[0]), Math.round(offset[1] + target[1]));
  } else {
    console.error(`unknown command ${command}`);
    process.exit(64);
  }
} finally {
  found.forEach((f) => f.c.close());
}
