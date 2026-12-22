// The recap cards, as in the EventConductor series (chapter 40), same helper kit (series.js H). Real output is in live.mjs.
window.VIEWS = Object.assign(window.VIEWS || {}, {
  /** Recap: cards in a grid, each appearing at its cue; an optional strip below. spec: { head, items, cols, strip, stripAt } */
  cards(root, sc, H) {
    const { el, css, S, vis, eout, at, esc, rich } = H;
    const spec = sc.spec;
    const head = el('div', 'eyebrow', esc(S(spec.head)), root); css(head, { position: 'absolute', left: 150, top: 110 });
    const grid = el('div', 'abs', null, root);
    css(grid, { left: 150, top: 190, width: 1620, display: 'grid', gridTemplateColumns: `repeat(${spec.cols ?? 2}, 1fr)`, gap: '30px' });
    const cards = S(spec.items).map(([name, tag, line, cue]) => {
      const c = el('div', 'card', null, grid); css(c, { position: 'relative', minHeight: spec.cardH ?? 230, padding: '34px 40px' });
      const n = el('div', null, esc(name), c); css(n, { fontFamily: 'var(--mono)', fontWeight: 700, fontSize: spec.nameSize ?? 44, paddingRight: tag ? (spec.tagRoom ?? 210) : 0 });
      if (tag) { const tg = el('span', 'chip az', esc(tag), c); css(tg, { position: 'absolute', right: 30, top: 30, fontSize: 22, padding: '6px 16px' }); }
      const l = el('div', 'lead', rich(line), c); css(l, { marginTop: 20, fontSize: 30 });
      return { c, cue };
    });
    let strip = null;
    if (spec.strip) {
      strip = el('div', 'card', null, root); css(strip, { left: 150, top: spec.stripTop ?? 760, width: 1620, padding: '30px 44px' });
      strip.innerHTML = S(spec.strip).map((s) => `<div class="note" style="position:relative;margin:6px 0">${rich(s)}</div>`).join('');
    }
    return (t) => {
      head.style.opacity = vis(t, 0.1, 1e9, 0.5);
      for (const k of cards) { const v = vis(t, at(sc, k.cue), 1e9, 0.5); k.c.style.opacity = v; k.c.style.transform = `translateY(${(1 - eout(v)) * 30}px)`; }
      if (strip) { const v = vis(t, at(sc, spec.stripAt), 1e9, 0.5); strip.style.opacity = v; strip.style.transform = `translateY(${(1 - eout(v)) * 20}px)`; }
    };
  },
});
