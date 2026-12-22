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
  /** `code` | `password` | `text` | `credentials` (a supervisor override: another user's id + secret). */
  input: string;
  prompt?: string;
  actionId?: string;
}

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
  const data = command?.data as Partial<StepUpChallenge> | undefined;
  if (!data || typeof data.challenge !== 'string' || !data.challenge) return undefined;
  return {
    challenge: data.challenge,
    method: typeof data.method === 'string' ? data.method : '',
    input: typeof data.input === 'string' ? data.input : 'code',
    prompt: typeof data.prompt === 'string' ? data.prompt : undefined,
    actionId: typeof data.actionId === 'string' ? data.actionId : undefined,
  };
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
}

const TEXTS: Record<ChromeLanguage, StepUpTexts> = {
  en: { title: "Confirm it's you", codePrompt: 'Enter the code from your authenticator app.', passwordPrompt: 'Enter your password.', textPrompt: 'Enter the confirmation.', confirm: 'Confirm', cancel: 'Cancel', failed: 'Could not check the confirmation. Try again.', overrideTitle: 'Supervisor approval', credentialsPrompt: 'A supervisor must approve this action. Ask them to enter their own user and PIN.', userLabel: "Approver's user", secretLabel: 'PIN or password' },
  es: { title: 'Confirma que eres tú', codePrompt: 'Escribe el código de tu aplicación de autenticación.', passwordPrompt: 'Escribe tu contraseña.', textPrompt: 'Escribe la confirmación.', confirm: 'Confirmar', cancel: 'Cancelar', failed: 'No se ha podido comprobar la confirmación. Inténtalo de nuevo.', overrideTitle: 'Aprobación de un supervisor', credentialsPrompt: 'Un supervisor debe aprobar esta acción. Pídele que escriba su propio usuario y PIN.', userLabel: 'Usuario que aprueba', secretLabel: 'PIN o contraseña' },
  fr: { title: 'Confirmez votre identité', codePrompt: 'Saisissez le code de votre application d’authentification.', passwordPrompt: 'Saisissez votre mot de passe.', textPrompt: 'Saisissez la confirmation.', confirm: 'Confirmer', cancel: 'Annuler', failed: 'Impossible de vérifier la confirmation. Réessayez.', overrideTitle: 'Approbation d’un superviseur', credentialsPrompt: 'Un superviseur doit approuver cette action. Demandez-lui de saisir son propre identifiant et son code PIN.', userLabel: 'Identifiant de l’approbateur', secretLabel: 'Code PIN ou mot de passe' },
  de: { title: 'Bestätigen Sie, dass Sie es sind', codePrompt: 'Geben Sie den Code aus Ihrer Authentifizierungs-App ein.', passwordPrompt: 'Geben Sie Ihr Passwort ein.', textPrompt: 'Geben Sie die Bestätigung ein.', confirm: 'Bestätigen', cancel: 'Abbrechen', failed: 'Die Bestätigung konnte nicht geprüft werden. Versuchen Sie es erneut.', overrideTitle: 'Genehmigung durch Vorgesetzte', credentialsPrompt: 'Ein Vorgesetzter muss diese Aktion genehmigen. Bitten Sie ihn, seinen eigenen Benutzer und seine PIN einzugeben.', userLabel: 'Benutzer des Genehmigenden', secretLabel: 'PIN oder Passwort' },
  pt: { title: 'Confirme que é você', codePrompt: 'Digite o código do seu aplicativo de autenticação.', passwordPrompt: 'Digite sua senha.', textPrompt: 'Digite a confirmação.', confirm: 'Confirmar', cancel: 'Cancelar', failed: 'Não foi possível verificar a confirmação. Tente novamente.', overrideTitle: 'Aprovação de um supervisor', credentialsPrompt: 'Um supervisor precisa aprovar esta ação. Peça que ele digite o próprio usuário e PIN.', userLabel: 'Usuário que aprova', secretLabel: 'PIN ou senha' },
  it: { title: 'Conferma che sei tu', codePrompt: 'Inserisci il codice dalla tua app di autenticazione.', passwordPrompt: 'Inserisci la tua password.', textPrompt: 'Inserisci la conferma.', confirm: 'Conferma', cancel: 'Annulla', failed: 'Impossibile verificare la conferma. Riprova.', overrideTitle: 'Approvazione di un supervisore', credentialsPrompt: 'Un supervisore deve approvare questa azione. Chiedigli di inserire il proprio utente e PIN.', userLabel: 'Utente che approva', secretLabel: 'PIN o password' },
};

export function stepUpTexts(locale: string | null | undefined): StepUpTexts {
  return TEXTS[chromeLanguageOf(locale)];
}

export const ALL_STEP_UP_TEXTS: Readonly<Record<ChromeLanguage, StepUpTexts>> = TEXTS;

/** The prompt the dialog shows: the provider's own, else ours for the input kind. */
export function stepUpPrompt(challenge: StepUpChallenge, texts: StepUpTexts): string {
  if (challenge.prompt) return challenge.prompt;
  return challenge.input === 'password' ? texts.passwordPrompt : challenge.input === 'text' ? texts.textPrompt
    : isSupervisorOverride(challenge) ? texts.credentialsPrompt : texts.codePrompt;
}
