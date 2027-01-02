import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { TouchableOpacity } from '../ui/Touchable';
import { Text } from '../ui/Text';
import { theme, themed } from '../theme';
import { buttonA11y } from '../a11y/a11y';
import { uploadedId } from '../core/uploadEndpoint';
import type { MateuApiClient } from '../api/MateuApiClient';
import { pickFiles } from './pickFiles';

interface StoredFile { id: string; name: string }

/** A `file` field (List<File>): each file goes to /upload as multipart/form-data, the value keeps `[{id, name}]`. */
export function FilesField({ value, editable, api, onChange }: {
  value: unknown; editable: boolean; api: MateuApiClient; onChange: (files: StoredFile[]) => void;
}) {
  const files = Array.isArray(value) ? (value as StoredFile[]).filter((f) => !!f && typeof f === 'object' && 'id' in f) : [];
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string[]>([]);
  const add = async () => {
    const picked = await pickFiles();
    if (picked.length === 0) return;
    setBusy(true);
    setFailed([]);
    let kept = files;
    for (const file of picked) {
      const id = await uploadedId(api, file);
      if (id) onChange(kept = [...kept, { id, name: file.name }]);
      else setFailed((f) => [...f, file.name]);
    }
    setBusy(false);
  };
  return (
    <View style={styles.list}>
      {files.map((file) => (
        <View key={file.id} style={styles.row}>
          <Text style={styles.name} numberOfLines={2}>{file.name}</Text>
          {editable && (
            <TouchableOpacity {...buttonA11y({ label: `Remove ${file.name}` })} style={styles.button} onPress={() => onChange(files.filter((f) => f !== file))}>
              <Text style={styles.buttonText}>✕</Text>
            </TouchableOpacity>
          )}
        </View>
      ))}
      {failed.map((name) => <Text key={name} style={styles.error} accessibilityRole="alert">{name}: the file could not be uploaded.</Text>)}
      {!editable && files.length === 0 && <Text style={styles.name}>—</Text>}
      {editable && (
        <TouchableOpacity {...buttonA11y({ label: 'Choose files', disabled: busy })} style={styles.button} disabled={busy} onPress={() => void add()}>
          <Text style={styles.buttonText}>{busy ? 'Uploading…' : 'Choose files'}</Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  list: { gap: 6, alignItems: 'flex-start' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, maxWidth: '100%' },
  name: { flexShrink: 1, fontSize: 14, color: theme.ink },
  button: { minHeight: 40, minWidth: 40, paddingHorizontal: 12, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: theme.border, borderRadius: theme.radiusSm },
  buttonText: { fontSize: 14, color: theme.primary, fontWeight: '600' },
  error: { fontSize: 14, color: theme.danger },
}));
