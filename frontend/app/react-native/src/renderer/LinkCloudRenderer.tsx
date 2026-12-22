import React from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import { Switch as PaperSwitch } from 'react-native-paper';
import { TouchableOpacity } from '../ui/Touchable';
import { Text } from '../ui/Text';
import { useViewController } from './MateuViewHost';
import { theme, themed } from '../theme';
import { buttonA11y, headingA11y } from '../a11y/a11y';
import { interpolate } from '../core/expressions';
import { cloudColumnsFor, cloudHeading, linkCloudView, type CloudLink, type LinkCloudMeta } from './linkCloud';

/**
 * The inline action panel (link cloud) of a record page: one block per category in up to
 * `columns` columns (fewer on a narrow screen), populated links first and bold with their count,
 * empty ones dimmed, "Show more" and the "Hide empty" switch. Ordering / cut / columns live in
 * `linkCloud.ts`; this only paints and keeps the client-side state. A link runs its action like
 * a `Button` (`controller.runAction(actionId, parameters)`).
 */
export function LinkCloudRenderer({ metadata, state }: { metadata: Record<string, unknown>; state: Record<string, unknown> }) {
  const controller = useViewController();
  const meta = metadata as LinkCloudMeta;
  const { width } = useWindowDimensions();
  const [expanded, setExpanded] = React.useState<Set<number>>(() => new Set());
  const [hideEmpty, setHideEmpty] = React.useState(false);
  const heading = interpolate(cloudHeading(meta), { state });
  const blocks = linkCloudView(meta, { expanded, hideEmpty });
  const columns = cloudColumnsFor(meta, width);
  const hideLabel = 'Hide empty';

  const choose = (link: CloudLink) => {
    if (link.disabled || !link.actionId) return;
    void controller.runAction(link.actionId, link.parameters);
  };

  return (
    <View style={styles.cloud} accessibilityLabel={heading || 'Related'}>
      {(!!heading || !!meta.hideUnpopulatedToggle) && (
        <View style={styles.head}>
          {heading ? <Text {...headingA11y(2)} style={styles.heading}>{heading}</Text> : <View />}
          {!!meta.hideUnpopulatedToggle && (
            <View style={styles.toggleRow}>
              <Text style={styles.toggleLabel}>{hideLabel}</Text>
              <PaperSwitch accessibilityLabel={hideLabel} accessibilityRole="switch" value={hideEmpty} onValueChange={setHideEmpty} />
            </View>
          )}
        </View>
      )}
      <View style={styles.blocks}>
        {blocks.map((block) => (
          <View key={block.index} style={[styles.block, { width: `${100 / columns}%` }]}>
            {!!block.title && <Text {...headingA11y(3)} style={styles.blockTitle}>{interpolate(block.title, { state })}</Text>}
            {block.links.map((link, i) => {
              const text = interpolate(link.label, { state });
              return (
                <TouchableOpacity
                  key={`${link.actionId}-${i}`}
                  {...buttonA11y({ role: 'link', label: link.countText ? `${text} (${link.countText})` : text, disabled: link.disabled })}
                  disabled={link.disabled}
                  style={styles.link}
                  onPress={() => choose(link)}
                >
                  <Text style={[styles.linkText, link.populated ? styles.populated : styles.empty, link.disabled && styles.disabled]}>
                    {text}
                    {link.countText ? <Text style={styles.count}>{`  ${link.countText}`}</Text> : null}
                  </Text>
                </TouchableOpacity>
              );
            })}
            {block.hiddenCount > 0 && (
              <TouchableOpacity
                {...buttonA11y({ label: block.moreLabel })}
                style={styles.link}
                onPress={() => setExpanded((prev) => new Set(prev).add(block.index))}
              >
                <Text style={styles.more}>{block.moreLabel}</Text>
              </TouchableOpacity>
            )}
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  cloud: { paddingVertical: theme.spacing.sm },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: theme.spacing.xs },
  heading: { fontSize: 16, fontWeight: '600', color: theme.ink },
  toggleRow: { flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm },
  toggleLabel: { fontSize: 14, color: theme.muted },
  blocks: { flexDirection: 'row', flexWrap: 'wrap' },
  block: { paddingRight: theme.spacing.md, paddingBottom: theme.spacing.sm },
  blockTitle: { fontSize: 13, fontWeight: '700', color: theme.muted, textTransform: 'uppercase', marginBottom: 2 },
  link: { paddingVertical: 6 },
  linkText: { fontSize: 14, color: theme.info },
  populated: { fontWeight: '700' },
  empty: { color: theme.muted },
  disabled: { color: theme.faint },
  count: { fontSize: 12, fontWeight: '600', color: theme.muted },
  more: { fontSize: 14, color: theme.primary },
}));
