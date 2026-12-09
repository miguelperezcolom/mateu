import { useMemo, useState } from 'react';
import { sessionMemory } from '../core/collectionMemory';
import { autoPeersOf, pageFetchDepsOf, routeOfStep, type AutoPeer } from '../core/collectionPages';
import type { MateuViewController } from '../core/MateuViewController';

/**
 * The automatic previous / next of a record page that declares none (core/collectionMemory +
 * core/sideways): from the collection it was reached from, drawn with the page header's peer
 * arrows. Null = nothing automatic (a declared peerNav wins; a cold deep link has none). A press on
 * a side at the page's edge asks the collection for the adjacent page first (`busy` meanwhile).
 */
export function useAutoPeers(controller: MateuViewController, declared: unknown, off: boolean): {
  prev: AutoPeer; next: AutoPeer; busy: boolean; go: (side: 'prev' | 'next') => void;
} | null {
  const route = String(controller.currentRoute ?? '');
  const hasDeclared = !!declared && typeof declared === 'object';
  const at = useMemo(() => (off || hasDeclared || !route ? null : sessionMemory.atRecord(route)), [off, hasDeclared, route]);
  const [busy, setBusy] = useState(false);
  const peers = autoPeersOf(at);
  if (!peers || !at) return null;
  const go = (side: 'prev' | 'next') => {
    const step = peers[side].step;
    if (!step || busy) return;
    setBusy(true);
    void routeOfStep(sessionMemory, at, step, route, pageFetchDepsOf(controller.session))
      .then((target) => {
        if (target) controller.session.openView({ label: '', route: target, consumedRoute: '', serverSideType: '' });
      })
      .finally(() => setBusy(false));
  };
  return { ...peers, busy, go };
}
