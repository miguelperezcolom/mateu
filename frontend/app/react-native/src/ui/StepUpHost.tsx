/**
 * The step-up dialog ("Confirm it's you"): ONE field — a one-time code, a password or a text, as
 * the server's provider asks — and Cancel / Confirm. A supervisor override (input `credentials`)
 * shows two labelled fields: the approver's user id and their PIN / password — the user field with
 * autofill off, the secret masked as a one-time code, so the signed-in clerk's saved credentials
 * are neither offered nor saved over. It installs itself as the api client's asker
 * (core/stepUp.ts); the server checks what was typed and issues the proof. Its own Modal, like
 * ConfirmHost, so it opens over a drawer or a sheet.
 *
 * The verifiers (3.4):
 *  - `digits`: the code field (and an override's secret) is a one-time code field of that length:
 *    number pad, `oneTimeCode` / `one-time-code` (NOT Android's `sms-otp`: a TOTP never comes by
 *    SMS, and the SMS autofill would offer the wrong thing);
 *  - `enrolment`: a phone cannot scan its own screen, so the first thing offered is "Open in
 *    authenticator app" (the otpauth: URI through Linking: Google Authenticator, Authy, 1Password…
 *    take it), then the key in groups of four as selectable text (long-press → Copy; the app has
 *    no clipboard dependency and none is added for this). The QR is drawn too (react-native-svg is
 *    already a dependency) — useful on a tablet, scanned by the user's phone;
 *  - input `redirect`: the identity provider in an in-app auth session (expo-web-browser), but
 *    ONLY when the server's redirect URI is one of this app's schemes — the usual one is a page of
 *    the web app, which an auth session cannot be handed back reliably; then the dialog says the
 *    action needs a web browser and is cancelled (core/stepUp.ts stepUpRedirectTarget).
 */
import React, { useEffect, useState } from 'react';
import { Linking, Modal, Platform, StyleSheet, View } from 'react-native';
import { Surface, Text } from 'react-native-paper';
import { SvgXml } from 'react-native-svg';
import * as WebBrowser from 'expo-web-browser';
import { announce, fieldA11y, modalA11y } from '../a11y/a11y';
import { appScheme } from '../core/appScheme';
import { OIDC_REDIRECT_SCHEME } from '../core/oidc';
import {
  groupedSecret, isRedirectStepUp, isSupervisorOverride, setStepUpAsker, stepUpCallbackResponse, stepUpPrompt,
  stepUpRedirectTarget, stepUpTexts, svgOfDataUrl, type StepUpAnswer, type StepUpChallenge, type StepUpEnrolment,
} from '../core/stepUp';
import { uiLocale } from '../core/money';
import { theme, themed } from '../theme';
import { MateuButton, OutlinedInput } from './controls';

const MONO = Platform.select({ ios: 'Menlo', android: 'monospace', default: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace' });

/** The schemes an auth session can come back to: the build's own, else the hub's. */
const appSchemes = (): string[] => [appScheme() || OIDC_REDIRECT_SCHEME];

type Pending = { challenge: StepUpChallenge; error?: string; resolve: (value: string | StepUpAnswer | null) => void };

export function StepUpHost() {
  const [pending, setPending] = useState<Pending | null>(null);
  const [value, setValue] = useState('');
  const [user, setUser] = useState('');
  const [browsing, setBrowsing] = useState(false);
  useEffect(() => {
    setStepUpAsker((challenge, error) => new Promise((resolve) => {
      setValue('');
      setUser('');
      if (error) announce(error);
      setPending({ challenge, error, resolve });
    }));
    return () => setStepUpAsker(undefined);
  }, []);
  const texts = stepUpTexts(uiLocale());
  const finish = (answer: string | StepUpAnswer | null) => {
    pending?.resolve(answer);
    setPending(null);
    setBrowsing(false);
    // what was typed does not linger once handed over
    setValue('');
    setUser('');
  };
  const typed = value.trim();
  const override = isSupervisorOverride(pending?.challenge);
  const approver = user.trim();
  const ready = !!typed && (!override || !!approver);
  const submit = () => { if (ready) finish(override ? { user: approver, response: typed } : typed); };
  const title = override ? texts.overrideTitle : texts.title;
  const prompt = pending ? stepUpPrompt(pending.challenge, texts) : '';
  const input = pending?.challenge.input;
  const digits = pending?.challenge.digits;
  const redirect = isRedirectStepUp(pending?.challenge);
  const redirectTarget = pending && redirect ? stepUpRedirectTarget(pending.challenge, appSchemes()) : undefined;
  // input `redirect`: the IdP in an auth session; a dismissed session leaves the dialog (retry or
  // cancel); an answer goes to `_step-up-verify` like a typed code
  const continueAtProvider = async () => {
    if (!pending?.challenge.url || !redirectTarget || browsing) return;
    setBrowsing(true);
    try {
      const result = await WebBrowser.openAuthSessionAsync(pending.challenge.url, redirectTarget);
      const response = result.type === 'success' ? stepUpCallbackResponse(result.url) : undefined;
      if (response) { finish(response); return; }
    } catch {
      // no browser to open: the dialog stays, Cancel is there
    }
    setBrowsing(false);
  };
  return (
    <Modal visible={!!pending} transparent animationType="fade" statusBarTranslucent onRequestClose={() => finish(null)}>
      <View style={styles.center}>
        {!!pending && (
          <Surface elevation={3} style={styles.dialog} {...modalA11y(title)}>
            <Text variant="headlineSmall" style={styles.title} accessibilityRole="header">{title}</Text>
            {redirect && !redirectTarget ? (
              <Text variant="bodyMedium" style={styles.message} accessibilityLiveRegion="assertive">{texts.redirectUnsupported}</Text>
            ) : (
              <Text variant="bodyMedium" style={styles.message}>{prompt}</Text>
            )}
            {!!pending.challenge.enrolment && !redirect && !override && <Enrolment enrolment={pending.challenge.enrolment} texts={texts} />}
            {redirect ? (
              pending.error ? <Text variant="bodySmall" style={styles.error} accessibilityLiveRegion="assertive">{pending.error}</Text> : null
            ) : override ? (
              <>
                <OutlinedInput
                  label={texts.userLabel}
                  required
                  value={user}
                  onChangeText={setUser}
                  error={pending.error}
                  autoFocus
                  autoComplete="off"
                  textContentType="none"
                  autoCorrect={false}
                  autoCapitalize="none"
                  importantForAutofill="no"
                  maxLength={256}
                  a11y={fieldA11y({ label: texts.userLabel, required: true, error: pending.error })}
                />
                <OutlinedInput
                  label={texts.secretLabel}
                  required
                  value={value}
                  onChangeText={setValue}
                  // the approver's authenticator code (supervisor-totp): no secret worth masking,
                  // and the number pad matters at the desk; a PIN / password stays masked
                  secureTextEntry={!digits}
                  keyboardType={digits ? 'number-pad' : 'default'}
                  autoComplete="one-time-code"
                  textContentType="oneTimeCode"
                  importantForAutofill="no"
                  autoCapitalize="none"
                  maxLength={digits ?? 1024}
                  onSubmitEditing={submit}
                  a11y={fieldA11y({ label: texts.secretLabel, required: true, error: pending.error })}
                />
              </>
            ) : (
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
              maxLength={input === 'code' && digits ? digits : 1024}
              style={input === 'code' ? styles.code : undefined}
              onSubmitEditing={submit}
              a11y={fieldA11y({ label: prompt, required: true, error: pending.error })}
            />
            )}
            <View style={styles.actions}>
              <MateuButton label={texts.cancel} buttonStyle="tertiary" onPress={() => finish(null)} />
              {redirect ? (
                redirectTarget ? <MateuButton label={texts.redirectButton} buttonStyle="primary" disabled={browsing} onPress={continueAtProvider} /> : null
              ) : (
                <MateuButton label={texts.confirm} buttonStyle="primary" disabled={!ready} onPress={submit} />
              )}
            </View>
          </Surface>
        )}
      </View>
    </Modal>
  );
}

/**
 * Setting the authenticator up: the link that opens it (first: on a phone it is THE way), the QR
 * (for a second device), the key by hand. Lives in the dialog only — gone with it.
 */
function Enrolment({ enrolment, texts }: { enrolment: StepUpEnrolment; texts: ReturnType<typeof stepUpTexts> }) {
  const svg = svgOfDataUrl(enrolment.qr);
  return (
    <View style={styles.enrol}>
      <Text variant="titleMedium" style={styles.enrolTitle} accessibilityRole="header">{texts.enrolTitle}</Text>
      <Text variant="bodyMedium" style={styles.message}>{texts.enrolPrompt}</Text>
      <MateuButton
        label={texts.enrolOpenApp}
        buttonStyle="secondary"
        // no authenticator installed: nothing opens, the key below still works
        onPress={() => { Linking.openURL(enrolment.uri).catch(() => undefined); }}
      />
      {!!svg && (
        <View style={styles.qr} accessible accessibilityRole="image" accessibilityLabel={texts.enrolQrAlt}>
          <SvgXml xml={svg} width={180} height={180} />
        </View>
      )}
      <Text variant="bodySmall" style={styles.manual}>{texts.enrolManual}</Text>
      <Text selectable style={styles.secret} accessibilityLabel={enrolment.secret}>{groupedSecret(enrolment.secret)}</Text>
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: 'rgba(0,0,0,0.32)' },
  dialog: { width: '100%', maxWidth: 400, borderRadius: theme.radiusLg, padding: 24, backgroundColor: theme.surface },
  title: { color: theme.ink, marginBottom: 16 },
  message: { color: theme.muted, marginBottom: 16 },
  error: { color: theme.danger, marginBottom: 8 },
  code: { letterSpacing: 6 },
  enrol: { marginBottom: 16, paddingBottom: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.muted },
  enrolTitle: { color: theme.ink, marginBottom: 8 },
  qr: { alignSelf: 'center', marginVertical: 12, padding: 8, backgroundColor: '#fff' },
  manual: { color: theme.muted, marginTop: 8, marginBottom: 4 },
  secret: { fontFamily: MONO, fontSize: 16, letterSpacing: 1, color: theme.ink },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', flexWrap: 'wrap', gap: 8, marginTop: 16 },
}));
