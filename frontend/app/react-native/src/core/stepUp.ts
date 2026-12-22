/**
 * Step-up authentication on the client — the MIRROR of libs/mateu `infra/http/stepUp.ts` (keep
 * them in step). The server holds a `@StepUp` action until the request carries a proof it issued:
 * read the challenge off the answer, ask the user, send what they typed to `_step-up-verify` and
 * repeat the request with the proof in `X-Mateu-Step-Up`. The client decides nothing.
 */
import { chromeLanguageOf, type ChromeLanguage } from './chromeLanguage.ts';

export const STEP_UP_HEADER = 'X-Mateu-Step-Up';
export const STEP_UP_VERIFY_ACTION = '_step-up-verify';
export const MAX_STEP_UP_ATTEMPTS = 6;

export interface StepUpChallenge {
  challenge: string;
  method: string;
  /**
   * `code` | `password` | `text` | `credentials` (a supervisor override: another user's id + secret)
   * | `redirect` (re-authenticate at the identity provider, in a browser).
   */
  input: string;
  prompt?: string;
  actionId?: string;
  /** The answer is a numeric code of this length (a TOTP): the code field, or an override's secret. */
  digits?: number;
  /** The caller has no authenticator yet: set it up first (otpauth: URI, Base32 key, QR as data URL). */
  enrolment?: StepUpEnrolment;
  /** Input `redirect`: the identity provider's authorization URL. */
  url?: string;
}

export interface StepUpEnrolment { uri: string; secret: string; qr: string }

/** A supervisor override's answer: the approver's user id and their secret (PIN / password). */
export interface StepUpAnswer { response: string; user?: string }

/** What the user typed (the one field, or the approver's id + secret), or null when they cancelled. */
export type StepUpAsker = (challenge: StepUpChallenge, error?: string) => Promise<string | StepUpAnswer | null>;

/** Whether the challenge asks for ANOTHER user's id and secret (a supervisor override). */
export function isSupervisorOverride(challenge: StepUpChallenge | null | undefined): boolean {
  return challenge?.input === 'credentials';
}

/** The parameters `_step-up-verify` is sent (an override adds the approver's user id); never kept. */
export function stepUpVerifyParameters(challenge: StepUpChallenge, answer: StepUpAnswer): Record<string, string> {
  return answer.user != null && isSupervisorOverride(challenge)
    ? { challenge: challenge.challenge, user: answer.user, response: answer.response }
    : { challenge: challenge.challenge, response: answer.response };
}

export interface StepUpVerdict { proof?: string; error?: string }

type Increment = { commands?: { type?: string; data?: unknown }[]; messages?: unknown[]; fragments?: { data?: unknown }[] };

export function stepUpChallengeOf(increment: unknown): StepUpChallenge | undefined {
  const command = (increment as Increment | null | undefined)?.commands?.find((c) => c?.type === 'StepUpRequired');
  const data = command?.data as Partial<Record<keyof StepUpChallenge, unknown>> | undefined;
  if (!data || typeof data.challenge !== 'string' || !data.challenge) return undefined;
  const { digits, enrolment, url } = stepUpExtrasOf(data);
  return {
    challenge: data.challenge,
    method: typeof data.method === 'string' ? data.method : '',
    input: typeof data.input === 'string' ? data.input : 'code',
    prompt: typeof data.prompt === 'string' ? data.prompt : undefined,
    actionId: typeof data.actionId === 'string' ? data.actionId : undefined,
    // the extras only when present: a challenge without them reads exactly as before 3.4
    ...(digits !== undefined ? { digits } : {}),
    ...(enrolment ? { enrolment } : {}),
    ...(url ? { url } : {}),
  };
}

/** The 3.4 extras of a challenge (digits, enrolment, redirect url). */
export type StepUpExtras = Pick<StepUpChallenge, 'digits' | 'enrolment' | 'url'>;

/**
 * The 3.4 extras, each kept only when well formed — the SAME rules as libs/mateu `stepUpExtrasOf`
 * (keep them in step; the React web renderers read the challenge with THIS parser): a code length
 * worth a numeric field (4–10), an enrolment only when complete — its link must be an `otpauth:`
 * URI (never `javascript:`) and its picture an image `data:` URL (what the server drew, never a
 * fetch to elsewhere) — and an IdP URL only http(s) (opening a `javascript:` URL would run it).
 */
export function stepUpExtrasOf(data: { digits?: unknown; enrolment?: unknown; url?: unknown } | null | undefined): StepUpExtras {
  return { digits: digitsOf(data?.digits), enrolment: enrolmentOf(data?.enrolment), url: redirectUrlOf(data?.url) };
}

function digitsOf(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isInteger(value) && value >= 4 && value <= 10 ? value : undefined;
}

function enrolmentOf(value: unknown): StepUpEnrolment | undefined {
  const e = value as Partial<StepUpEnrolment> | null | undefined;
  if (!e || typeof e !== 'object') return undefined;
  if (typeof e.uri !== 'string' || !e.uri.toLowerCase().startsWith('otpauth://')) return undefined;
  if (typeof e.secret !== 'string' || !e.secret) return undefined;
  if (typeof e.qr !== 'string' || !e.qr.toLowerCase().startsWith('data:image/')) return undefined;
  return { uri: e.uri, secret: e.secret, qr: e.qr };
}

function redirectUrlOf(value: unknown): string | undefined {
  if (typeof value !== 'string' || !value) return undefined;
  try {
    const protocol = new URL(value).protocol;
    return protocol === 'https:' || protocol === 'http:' ? value : undefined;
  } catch {
    return undefined;
  }
}

/** The Base32 key in groups of 4 ("JBSW Y3DP EHPK 3PXP"): far easier to copy by hand. */
export function groupedSecret(secret: string): string {
  return (secret.replace(/\s+/g, '').match(/.{1,4}/g) ?? []).join(' ');
}

/** Whether the challenge is answered at the identity provider (input `redirect`). */
export function isRedirectStepUp(challenge: StepUpChallenge | null | undefined): boolean {
  return challenge?.input === 'redirect';
}

/** Every state the OIDC verifier issues starts with it: how a callback is recognised as ours. */
export const STEP_UP_STATE_PREFIX = 'msu.';

/**
 * Where the identity provider sends the user back (the authorization URL's `redirect_uri`), when
 * THIS app can catch it in an in-app auth session (expo-web-browser openAuthSessionAsync): a URI of
 * one of the app's own schemes (`mateu://step-up`). The usual setting is a page of the WEB app
 * (`https://…`, what the web renderers' popup loads): an auth session cannot be handed an https
 * redirect reliably (iOS before 17.4 refuses it, Android only with verified app links), so then
 * the app says the action needs a web browser instead — undefined.
 */
export function stepUpRedirectTarget(challenge: StepUpChallenge, appSchemes: readonly string[]): string | undefined {
  if (!challenge.url) return undefined;
  let redirect: string | null;
  try {
    redirect = new URL(challenge.url).searchParams.get('redirect_uri');
  } catch {
    return undefined;
  }
  if (!redirect) return undefined;
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(redirect)?.[1]?.toLowerCase();
  if (!scheme || scheme === 'http' || scheme === 'https') return undefined;
  return appSchemes.some((s) => !!s && s.toLowerCase() === scheme) ? redirect : undefined;
}

/**
 * The answer `_step-up-verify` takes for input `redirect`: the callback URL's query string without
 * `?` — only when it carries one of our states (a stray deep link is no answer).
 */
export function stepUpCallbackResponse(callbackUrl: string | null | undefined): string | undefined {
  if (!callbackUrl) return undefined;
  const at = callbackUrl.indexOf('?');
  if (at < 0) return undefined;
  const query = callbackUrl.slice(at + 1).split('#')[0];
  const state = new URLSearchParams(query).get('state');
  return state && state.startsWith(STEP_UP_STATE_PREFIX) ? query : undefined;
}

/**
 * The SVG markup of the enrolment's QR (`data:image/svg+xml;base64,…`, or `;utf8,` / percent
 * encoded) for react-native-svg's SvgXml; undefined for any other image or a broken URL.
 */
export function svgOfDataUrl(qr: string | null | undefined): string | undefined {
  const m = /^data:image\/svg\+xml(;[^,]*)?,([\s\S]*)$/i.exec(qr ?? '');
  if (!m) return undefined;
  try {
    if (/;base64/i.test(m[1] ?? '')) {
      const binary = atob(m[2]);
      return new TextDecoder().decode(Uint8Array.from(binary, (c) => c.charCodeAt(0)));
    }
    return decodeURIComponent(m[2]);
  } catch {
    return undefined;
  }
}

/** The answer once the client asks itself: no command, no notice for renderers that cannot ask. */
export function withoutStepUpNotice(increment: unknown): unknown {
  const inc = increment as Increment;
  return { ...inc, commands: (inc.commands ?? []).filter((c) => c?.type !== 'StepUpRequired'), messages: [] };
}

export function stepUpVerdictOf(increment: unknown): StepUpVerdict {
  for (const fragment of (increment as Increment | null | undefined)?.fragments ?? []) {
    const value = (fragment?.data as Record<string, unknown> | undefined)?._stepUp as StepUpVerdict | undefined;
    if (value && typeof value === 'object') {
      if (typeof value.proof === 'string' && value.proof) return { proof: value.proof };
      if (typeof value.error === 'string' && value.error) return { error: value.error };
    }
  }
  return {};
}

/** Asks until the server gives a proof or the user cancels (null); a wrong answer is asked again. */
export async function confirmStepUp(
  challenge: StepUpChallenge,
  ask: StepUpAsker,
  verify: (answer: StepUpAnswer) => Promise<StepUpVerdict>,
  failedText: string,
): Promise<string | null> {
  let error: string | undefined;
  for (let attempt = 0; attempt < MAX_STEP_UP_ATTEMPTS; attempt++) {
    const typed = await ask(challenge, error);
    if (typed == null) return null;
    const answer: StepUpAnswer = typeof typed === 'string' ? { response: typed } : typed;
    let verdict: StepUpVerdict;
    try {
      verdict = await verify(answer);
    } catch {
      verdict = { error: failedText };
    }
    if (verdict.proof) return verdict.proof;
    error = verdict.error || failedText;
  }
  return null;
}

let asker: StepUpAsker | undefined;

/** How this app asks (the renderer installs its dialog; none = the server's notice is shown). */
export function setStepUpAsker(next: StepUpAsker | undefined): void { asker = next; }
export function stepUpAsker(): StepUpAsker | undefined { return asker; }

/** The dialog's words (the same as the web's chromeTexts `stepUp*`). */
export interface StepUpTexts {
  title: string; codePrompt: string; passwordPrompt: string; textPrompt: string;
  confirm: string; cancel: string; failed: string;
  /** A supervisor override's title, prompt and field labels. */
  overrideTitle: string; credentialsPrompt: string; userLabel: string; secretLabel: string;
  /** Enrolment: setting up the authenticator app. */
  enrolTitle: string; enrolPrompt: string; enrolQrAlt: string; enrolOpenApp: string; enrolManual: string;
  /** Input `redirect`: confirm at the identity provider — or why this app cannot. */
  redirectPrompt: string; redirectButton: string; redirectUnsupported: string;
}

const TEXTS: Record<ChromeLanguage, StepUpTexts> = {
  en: { title: "Confirm it's you", codePrompt: 'Enter the code from your authenticator app.', passwordPrompt: 'Enter your password.', textPrompt: 'Enter the confirmation.', confirm: 'Confirm', cancel: 'Cancel', failed: 'Could not check the confirmation. Try again.', overrideTitle: 'Supervisor approval', credentialsPrompt: 'A supervisor must approve this action. Ask them to enter their own user and PIN.', userLabel: "Approver's user", secretLabel: 'PIN or password', enrolTitle: "Set up your authenticator app", enrolPrompt: "Scan this QR code with your authenticator app, then type the 6-digit code it shows.", enrolQrAlt: "QR code to set up your authenticator app", enrolOpenApp: "Open in authenticator app", enrolManual: "Can't scan it? Enter this key:", redirectPrompt: "Confirm it's you at your identity provider: sign in again in the window that opens.", redirectButton: "Continue", redirectUnsupported: "This confirmation needs a web browser. Use the web app for this action." },
  es: { title: 'Confirma que eres tú', codePrompt: 'Escribe el código de tu aplicación de autenticación.', passwordPrompt: 'Escribe tu contraseña.', textPrompt: 'Escribe la confirmación.', confirm: 'Confirmar', cancel: 'Cancelar', failed: 'No se ha podido comprobar la confirmación. Inténtalo de nuevo.', overrideTitle: 'Aprobación de un supervisor', credentialsPrompt: 'Un supervisor debe aprobar esta acción. Pídele que escriba su propio usuario y PIN.', userLabel: 'Usuario que aprueba', secretLabel: 'PIN o contraseña', enrolTitle: "Configura tu app de autenticación", enrolPrompt: "Escanea este código QR con tu app de autenticación y escribe el código de 6 dígitos que muestra.", enrolQrAlt: "Código QR para configurar tu app de autenticación", enrolOpenApp: "Abrir en la app de autenticación", enrolManual: "¿No puedes escanearlo? Introduce esta clave:", redirectPrompt: "Confirma que eres tú en tu proveedor de identidad: vuelve a iniciar sesión en la ventana que se abre.", redirectButton: "Continuar", redirectUnsupported: "Esta confirmación necesita un navegador web. Usa la aplicación web para esta acción." },
  fr: { title: 'Confirmez votre identité', codePrompt: 'Saisissez le code de votre application d’authentification.', passwordPrompt: 'Saisissez votre mot de passe.', textPrompt: 'Saisissez la confirmation.', confirm: 'Confirmer', cancel: 'Annuler', failed: 'Impossible de vérifier la confirmation. Réessayez.', overrideTitle: 'Approbation d’un superviseur', credentialsPrompt: 'Un superviseur doit approuver cette action. Demandez-lui de saisir son propre identifiant et son code PIN.', userLabel: 'Identifiant de l’approbateur', secretLabel: 'Code PIN ou mot de passe', enrolTitle: "Configurez votre application d'authentification", enrolPrompt: "Scannez ce code QR avec votre application d'authentification, puis saisissez le code à 6 chiffres affiché.", enrolQrAlt: "Code QR pour configurer votre application d'authentification", enrolOpenApp: "Ouvrir dans l'application d'authentification", enrolManual: "Impossible de le scanner ? Saisissez cette clé :", redirectPrompt: "Confirmez votre identité auprès de votre fournisseur d'identité : reconnectez-vous dans la fenêtre qui s'ouvre.", redirectButton: "Continuer", redirectUnsupported: "Cette confirmation nécessite un navigateur web. Utilisez l'application web pour cette action." },
  de: { title: 'Bestätigen Sie, dass Sie es sind', codePrompt: 'Geben Sie den Code aus Ihrer Authentifizierungs-App ein.', passwordPrompt: 'Geben Sie Ihr Passwort ein.', textPrompt: 'Geben Sie die Bestätigung ein.', confirm: 'Bestätigen', cancel: 'Abbrechen', failed: 'Die Bestätigung konnte nicht geprüft werden. Versuchen Sie es erneut.', overrideTitle: 'Genehmigung durch Vorgesetzte', credentialsPrompt: 'Ein Vorgesetzter muss diese Aktion genehmigen. Bitten Sie ihn, seinen eigenen Benutzer und seine PIN einzugeben.', userLabel: 'Benutzer des Genehmigenden', secretLabel: 'PIN oder Passwort', enrolTitle: "Richten Sie Ihre Authenticator-App ein", enrolPrompt: "Scannen Sie diesen QR-Code mit Ihrer Authenticator-App und geben Sie den angezeigten 6-stelligen Code ein.", enrolQrAlt: "QR-Code zum Einrichten Ihrer Authenticator-App", enrolOpenApp: "In der Authenticator-App öffnen", enrolManual: "Scannen nicht möglich? Geben Sie diesen Schlüssel ein:", redirectPrompt: "Bestätigen Sie Ihre Identität bei Ihrem Identitätsanbieter: Melden Sie sich im sich öffnenden Fenster erneut an.", redirectButton: "Weiter", redirectUnsupported: "Diese Bestätigung erfordert einen Webbrowser. Verwenden Sie für diese Aktion die Web-App." },
  pt: { title: 'Confirme que é você', codePrompt: 'Digite o código do seu aplicativo de autenticação.', passwordPrompt: 'Digite sua senha.', textPrompt: 'Digite a confirmação.', confirm: 'Confirmar', cancel: 'Cancelar', failed: 'Não foi possível verificar a confirmação. Tente novamente.', overrideTitle: 'Aprovação de um supervisor', credentialsPrompt: 'Um supervisor precisa aprovar esta ação. Peça que ele digite o próprio usuário e PIN.', userLabel: 'Usuário que aprova', secretLabel: 'PIN ou senha', enrolTitle: "Configure a sua app de autenticação", enrolPrompt: "Leia este código QR com a sua app de autenticação e escreva o código de 6 dígitos que ela mostra.", enrolQrAlt: "Código QR para configurar a sua app de autenticação", enrolOpenApp: "Abrir na app de autenticação", enrolManual: "Não consegue ler? Introduza esta chave:", redirectPrompt: "Confirme que é você no seu fornecedor de identidade: inicie sessão novamente na janela que se abre.", redirectButton: "Continuar", redirectUnsupported: "Esta confirmação precisa de um navegador web. Use a aplicação web para esta ação." },
  it: { title: 'Conferma che sei tu', codePrompt: 'Inserisci il codice dalla tua app di autenticazione.', passwordPrompt: 'Inserisci la tua password.', textPrompt: 'Inserisci la conferma.', confirm: 'Conferma', cancel: 'Annulla', failed: 'Impossibile verificare la conferma. Riprova.', overrideTitle: 'Approvazione di un supervisore', credentialsPrompt: 'Un supervisore deve approvare questa azione. Chiedigli di inserire il proprio utente e PIN.', userLabel: 'Utente che approva', secretLabel: 'PIN o password', enrolTitle: "Configura la tua app di autenticazione", enrolPrompt: "Scansiona questo codice QR con la tua app di autenticazione, poi inserisci il codice a 6 cifre che mostra.", enrolQrAlt: "Codice QR per configurare la tua app di autenticazione", enrolOpenApp: "Apri nell'app di autenticazione", enrolManual: "Non riesci a scansionarlo? Inserisci questa chiave:", redirectPrompt: "Conferma la tua identità presso il tuo provider di identità: accedi di nuovo nella finestra che si apre.", redirectButton: "Continua", redirectUnsupported: "Questa conferma richiede un browser web. Usa l'app web per questa azione." },
};

export function stepUpTexts(locale: string | null | undefined): StepUpTexts {
  return TEXTS[chromeLanguageOf(locale)];
}

export const ALL_STEP_UP_TEXTS: Readonly<Record<ChromeLanguage, StepUpTexts>> = TEXTS;

/** The prompt the dialog shows: the provider's own, else ours for the input kind. */
export function stepUpPrompt(challenge: StepUpChallenge, texts: StepUpTexts): string {
  if (challenge.prompt) return challenge.prompt;
  return challenge.input === 'password' ? texts.passwordPrompt : challenge.input === 'text' ? texts.textPrompt
    : isRedirectStepUp(challenge) ? texts.redirectPrompt
      : isSupervisorOverride(challenge) ? texts.credentialsPrompt : texts.codePrompt;
}
