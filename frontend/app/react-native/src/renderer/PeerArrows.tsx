import React from 'react';
import { StyleSheet, View } from 'react-native';
import { MateuButton } from '../ui/controls';
import { pageHeaderExtrasOf } from './patternGaps';
import { useAutoPeers } from './useAutoPeers';
import type { MateuViewController } from '../core/MateuViewController';

/**
 * A header's previous / next record (the page header's arrows, for a header that had none — a
 * YAML Form's): its declared `peerNav`, else the automatic one of a record reached from a
 * collection (useAutoPeers). Nothing when neither.
 */
export function PeerArrows({ controller, metadata, off }: { controller: MateuViewController; metadata: Record<string, unknown>; off: boolean }) {
  const declared = off ? null : pageHeaderExtrasOf({ peerNav: metadata['peerNav'] }, '').peers;
  const auto = useAutoPeers(controller, metadata['peerNav'], off);
  const peers = declared ?? (auto ? {
    prev: { label: auto.prev.label, route: auto.prev.step && !auto.busy ? 'auto' : null },
    next: { label: auto.next.label, route: auto.next.step && !auto.busy ? 'auto' : null },
  } : null);
  if (!peers) return null;
  const press = (side: 'prev' | 'next', label: string, route: string) =>
    (!declared && auto ? auto.go(side) : controller.session.openView({ label, route, consumedRoute: '', serverSideType: '' }));
  return (
    <View style={styles.peers}>
      {(['prev', 'next'] as const).map((side) => {
        const peer = peers[side];
        if (!peer) return null;
        return (
          <MateuButton
            key={side}
            label={peer.label}
            icon={side === 'prev' ? 'chevron-left' : 'chevron-right'}
            accessibilityLabel={peer.label ? `${side === 'prev' ? 'Previous' : 'Next'}: ${peer.label}` : side === 'prev' ? 'Previous' : 'Next'}
            disabled={!peer.route}
            compact
            onPress={() => peer.route && press(side, peer.label, peer.route)}
          />
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  peers: { flexDirection: 'row', gap: 8, marginTop: 8 },
});
