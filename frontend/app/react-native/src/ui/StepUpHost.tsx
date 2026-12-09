/**
 * The step-up dialog ("Confirm it's you"): ONE field — a one-time code, a password or a text, as
 * the server's provider asks — and Cancel / Confirm. It installs itself as the api client's asker
 * (core/stepUp.ts); the server checks what was typed and issues the proof. Its own Modal, like
 * ConfirmHost, so it opens over a drawer or a sheet.
 */
import React, { useEffect, useState } from 'react';
import { Modal, StyleSheet, View } from 'react-native';
import { Surface, Text } from 'react-native-paper';
import { announce, fieldA11y, modalA11y } from '../a11y/a11y';
import { setStepUpAsker, stepUpPrompt, stepUpTexts, type StepUpChallenge } from '../core/stepUp';
import { uiLocale } from '../core/money';
import { theme, themed } from '../theme';
import { MateuButton, OutlinedInput } from './controls';

type Pending = { challenge: StepUpChallenge; error?: string; resolve: (value: string | null) => void };

export function StepUpHost() {
  const [pending, setPending] = useState<Pending | null>(null);
  const [value, setValue] = useState('');
  useEffect(() => {
    setStepUpAsker((challenge, error) => new Promise((resolve) => {
      setValue('');
      if (error) announce(error);
      setPending({ challenge, error, resolve });
    }));
    return () => setStepUpAsker(undefined);
  }, []);
  const texts = stepUpTexts(uiLocale());
  const finish = (answer: string | null) => {
    pending?.resolve(answer);
    setPending(null);
  };
  const typed = value.trim();
  const prompt = pending ? stepUpPrompt(pending.challenge, texts) : '';
  const input = pending?.challenge.input;
  return (
    <Modal visible={!!pending} transparent animationType="fade" statusBarTranslucent onRequestClose={() => finish(null)}>
      <View style={styles.center}>
        {!!pending && (
          <Surface elevation={3} style={styles.dialog} {...modalA11y(texts.title)}>
            <Text variant="headlineSmall" style={styles.title} accessibilityRole="header">{texts.title}</Text>
            <Text variant="bodyMedium" style={styles.message}>{prompt}</Text>
            <OutlinedInput
              value={value}
              onChangeText={setValue}
              error={pending.error}
              autoFocus
              secureTextEntry={input === 'password'}
              keyboardType={input === 'code' ? 'number-pad' : 'default'}
              textContentType={input === 'password' ? 'password' : input === 'code' ? 'oneTimeCode' : 'none'}
              autoComplete={input === 'password' ? 'current-password' : input === 'code' ? 'one-time-code' : 'off'}
              autoCapitalize="none"
              maxLength={1024}
              onSubmitEditing={() => typed && finish(typed)}
              a11y={fieldA11y({ label: prompt, required: true, error: pending.error })}
            />
            <View style={styles.actions}>
              <MateuButton label={texts.cancel} buttonStyle="tertiary" onPress={() => finish(null)} />
              <MateuButton label={texts.confirm} buttonStyle="primary" disabled={!typed} onPress={() => finish(typed)} />
            </View>
          </Surface>
        )}
      </View>
    </Modal>
  );
}

const styles = themed(() => StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: 'rgba(0,0,0,0.32)' },
  dialog: { width: '100%', maxWidth: 400, borderRadius: theme.radiusLg, padding: 24, backgroundColor: theme.surface },
  title: { color: theme.ink, marginBottom: 16 },
  message: { color: theme.muted, marginBottom: 16 },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', flexWrap: 'wrap', gap: 8, marginTop: 16 },
}));
