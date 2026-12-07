import React, { useState } from 'react';
import { ScrollView, Modal, StyleSheet, View } from 'react-native';
import { MIcon } from '../ui/controls';
import { TouchableOpacity } from '../ui/Touchable';
import { Text, TextInput } from '../ui/Text';
import { useViewController } from './MateuViewHost';
import { theme, themed } from '../theme';
import { buttonA11y, headingA11y, modalA11y } from '../a11y/a11y';
import { sessionMemory } from '../core/collectionMemory';
import { pageFetchDepsOf } from '../core/collectionPages';
import { sessionLevelRecents, type SwitchLevel, type SwitcherEntry } from '../core/levelSwitcher';
import { levelSwitcherTexts } from '../core/levelSwitcherTexts';
import { uiLocale } from '../core/money';
import { useLevelSwitcher } from './useLevelSwitcher';

/**
 * The switcher on a record crumb of the trail (navigation in depth §7, GitHub's `owner / repo ▾`):
 * a small ▾ after the crumb opening a bottom sheet with the other records of that level — the
 * server's siblings, the rows of the collection the record was reached from, the recent ones under
 * "Recent" — and a box that filters them and, after a pause, asks that collection's own search.
 * Picking one asks about unsaved changes like any navigation and goes to switchTarget: that level's
 * record swapped, the deeper collections kept. Draws nothing when there is nothing to offer (a cold
 * deep link with nothing remembered).
 */
export function LevelSwitcher({ trail, index, label }: { trail: SwitchLevel[]; index: number; label: string }) {
  const controller = useViewController();
  const session = controller.session;
  const [open, setOpen] = useState(false);
  const t = levelSwitcherTexts(uiLocale());
  const s = useLevelSwitcher({ trail, index, memory: sessionMemory, recents: sessionLevelRecents, deps: () => pageFetchDepsOf(session), open });
  if (!s.hasChoices && !open) return null;
  const name = t.switchLevel(label);

  const pick = async (entry: SwitcherEntry) => {
    const target = s.targetOf(entry);
    setOpen(false);
    if (!target) return;
    if (session.hasUnsavedChanges() && !(await session.confirmDiscard())) return;
    // a record of the remembered collection needs no link here: the memory finds it among its rows
    session.openView({ label: entry.text, route: target, consumedRoute: '', serverSideType: '' });
  };
  const firstRecent = s.entries.findIndex((e) => e.recent);

  return (
    <>
      <TouchableOpacity
        {...buttonA11y({ label: name, expanded: open })}
        hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
        style={styles.trigger}
        onPress={() => setOpen(true)}
      >
        <MIcon name="menu-down" size={18} />
      </TouchableOpacity>
      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <View style={styles.backdrop}>
          <View style={styles.sheet} {...modalA11y(name)}>
            <View style={styles.sheetHeader}>
              <Text style={styles.sheetTitle} numberOfLines={1}>{label}</Text>
              <TouchableOpacity {...buttonA11y({ label: 'Close' })} onPress={() => setOpen(false)}>
                <MIcon name="close" color={theme.ink} />
              </TouchableOpacity>
            </View>
            <TextInput
              style={styles.search}
              value={s.query}
              onChangeText={s.setQuery}
              placeholder={t.findRecord}
              placeholderTextColor={theme.faint}
              accessibilityLabel={t.findRecord}
              autoFocus
            />
            <ScrollView keyboardShouldPersistTaps="handled" accessibilityLabel={name}>
              {s.entries.length === 0 && <Text style={styles.empty}>{t.noRecordMatches}</Text>}
              {s.entries.map((entry, i) => (
                <React.Fragment key={entry.route}>
                  {i === firstRecent && <Text style={styles.group} {...headingA11y(2)}>{t.recentRecords}</Text>}
                  <TouchableOpacity
                    {...buttonA11y({ role: 'radio', selected: entry.current })}
                    style={[styles.option, entry.current && styles.optionSelected]}
                    onPress={() => void pick(entry)}
                  >
                    <Text style={[styles.optionLabel, entry.current && styles.optionLabelSelected]} numberOfLines={1}>{entry.text}</Text>
                    {entry.current && <MIcon name="check" size={20} color={theme.primary} />}
                  </TouchableOpacity>
                </React.Fragment>
              ))}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </>
  );
}

const styles = themed(() => StyleSheet.create({
  trigger: { paddingHorizontal: 2, justifyContent: 'center' },
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.35)' },
  sheet: { maxHeight: '75%', backgroundColor: theme.white, borderTopLeftRadius: 16, borderTopRightRadius: 16, paddingBottom: 24 },
  sheetHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 16, borderBottomWidth: 1, borderBottomColor: theme.divider },
  sheetTitle: { fontSize: 16, fontWeight: '700', color: theme.ink, flexShrink: 1 },
  search: { margin: 12, paddingHorizontal: 12, paddingVertical: 8, borderWidth: 1, borderColor: theme.border, borderRadius: theme.radiusSm, fontSize: 14, color: theme.ink },
  group: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 4, fontSize: 12, fontWeight: '700', color: theme.muted, textTransform: 'uppercase' },
  option: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: theme.divider },
  optionSelected: { backgroundColor: theme.infoBg },
  optionLabel: { flex: 1, fontSize: 16, color: theme.ink },
  optionLabelSelected: { fontWeight: '700' },
  empty: { padding: 16, color: theme.muted, textAlign: 'center' },
}));
