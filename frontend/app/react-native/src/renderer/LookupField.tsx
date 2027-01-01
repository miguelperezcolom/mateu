import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Modal, ScrollView, StyleSheet, View } from 'react-native';
import { TouchableOpacity } from '../ui/Touchable';
import { Text, TextInput } from '../ui/Text';
import { useViewController } from './MateuViewHost';
import { theme, themed } from '../theme';
import { buttonA11y } from '../a11y/a11y';
import { typedPick } from '../core/customValues';

interface LookupOption {
  value: string;
  label: string;
  description?: string | null;
}

interface Props {
  fieldId: string;
  label?: string;
  value: string;
  editable: boolean;
  /** The current value's label, as the server sent it (data["<fieldId>-label"]). */
  valueLabel?: string;
  /** Remote search action; defaults to the `search-<fieldId>` convention. */
  action?: string | null;
  onChange: (value: string) => void;
  /** @AllowCustomValue: Enter keeps the typed text, option or not. */
  allowCustom?: boolean;
}

/**
 * `@Lookup` / searchable selects: a button-like field opening a modal with a search box; typing
 * (debounced) runs the field's `search-<fieldId>` action and the options arrive as a data-only
 * fragment keyed by fieldId (`{ <fieldId>: { content: [{value,label}…] } }`) through the
 * controller's field data handler. The picked label is kept locally so the button can display
 * selections beyond the loaded page (the wire only stores the value).
 */
export function LookupField({ fieldId, label, value, editable, action, onChange, valueLabel, allowCustom }: Props) {
  const controller = useViewController();
  const [open, setOpen] = useState(false);
  const [searchText, setSearchText] = useState('');
  const [options, setOptions] = useState<LookupOption[]>([]);
  const [loading, setLoading] = useState(false);
  const [pickedLabel, setPickedLabel] = useState<string | null>(null);
  const debounce = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const searchAction = action || `search-${fieldId}`;

  useEffect(() => {
    controller.registerFieldDataHandler(fieldId, (data) => {
      const page = data as { content?: LookupOption[] } | LookupOption[] | null;
      const content = Array.isArray(page) ? page : page?.content ?? [];
      setOptions(content.filter((o) => o && o.value !== undefined && o.value !== null));
      setLoading(false);
    });
    return () => controller.unregisterFieldDataHandler(fieldId);
  }, [controller, fieldId]);

  const search = (text: string) => {
    setLoading(true);
    void controller.runAction(searchAction, { searchText: text }, true);
  };

  const openPanel = () => {
    if (!editable) return;
    setOpen(true);
    setSearchText('');
    search('');
  };

  const onType = (text: string) => {
    setSearchText(text);
    if (debounce.current) clearTimeout(debounce.current);
    debounce.current = setTimeout(() => search(text), 300);
  };

  const pick = (opt: LookupOption) => {
    setPickedLabel(opt.label);
    onChange(opt.value);
    setOpen(false);
  };

  // the label the server sent beside the value (data["<field>-label"]) — the raw id ("g2") used to show
  const display = pickedLabel ?? (value ? valueLabel || value : '');

  return (
    <View>
      <TouchableOpacity {...buttonA11y()} style={styles.input} onPress={openPanel} activeOpacity={editable ? 0.7 : 1}>
        <Text style={!display ? styles.placeholder : undefined}>{display || label || 'Select…'}</Text>
      </TouchableOpacity>
      {open && (
        <Modal accessibilityViewIsModal accessibilityLabel="Select a value" animationType="fade" transparent onRequestClose={() => setOpen(false)}>
          <TouchableOpacity {...buttonA11y()} style={styles.backdrop} activeOpacity={1} onPress={() => setOpen(false)}>
            <TouchableOpacity {...buttonA11y()} activeOpacity={1} style={styles.panel} onPress={() => {}}>
              <TextInput
                style={styles.search}
                value={searchText}
                onChangeText={onType}
                onSubmitEditing={() => {
                  const typed = allowCustom ? typedPick(options, true, searchText) : null;
                  if (typed === null) return;
                  // a search still waiting would only answer a closed panel
                  if (debounce.current) clearTimeout(debounce.current);
                  pick(options.find((o) => String(o.value) === typed) ?? { value: typed, label: typed });
                }}
                placeholder="Search…"
                autoFocus
                autoCapitalize="none"
              />
              {loading && <ActivityIndicator color={theme.primary} style={styles.spinner} />}
              <ScrollView style={styles.list} keyboardShouldPersistTaps="handled">
                {!loading && options.length === 0 && <Text style={styles.empty}>No results</Text>}
                {options.map((opt) => (
                  <TouchableOpacity {...buttonA11y()} key={opt.value} style={styles.option} onPress={() => pick(opt)}>
                    <Text style={opt.value === value ? styles.optionSelected : undefined}>{opt.label}</Text>
                    {!!opt.description && <Text style={styles.optionDescription}>{opt.description}</Text>}
                  </TouchableOpacity>
                ))}
              </ScrollView>
              {!!value && (
                <TouchableOpacity {...buttonA11y()} style={styles.clear} onPress={() => { setPickedLabel(null); onChange(''); setOpen(false); }}>
                  <Text style={styles.clearText}>Clear</Text>
                </TouchableOpacity>
              )}
            </TouchableOpacity>
          </TouchableOpacity>
        </Modal>
      )}
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  input: {
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: theme.radiusSm,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: theme.white,
    minHeight: 42,
    justifyContent: 'center',
  },
  placeholder: { color: theme.faint },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'center', padding: 24 },
  panel: { backgroundColor: theme.white, borderRadius: 12, padding: 12, maxHeight: '70%' },
  search: { borderWidth: 1, borderColor: theme.border, borderRadius: theme.radiusSm, paddingHorizontal: 12, paddingVertical: 8, fontSize: 14 },
  spinner: { marginTop: 8 },
  list: { marginTop: 8 },
  empty: { padding: 12, color: theme.faint, fontStyle: 'italic', fontSize: 14 },
  option: { paddingHorizontal: 12, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: theme.divider },
  optionSelected: { fontWeight: '700', color: theme.primary },
  optionDescription: { fontSize: 12, color: theme.faint, marginTop: 2 },
  clear: { padding: 10, alignItems: 'center' },
  clearText: { color: theme.danger, fontWeight: '600', fontSize: 14 },
}));
