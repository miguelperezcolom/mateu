/**
 * What a screen answered by an origin the app does NOT trust goes through before it is drawn — the
 * twin of the web client's `asAnsweredBy` (libs/mateu `infra/ui/untrustedDefinition.ts`). Which
 * origins are trusted is `CredentialScope.mayRunCode`; what is taken out is the HOST's business: a
 * renderer that runs in a page registers the web's strip (its document could run code a definition
 * brings), the native app registers nothing (it has no page to run it in).
 */
export type ScreenFilter = <T>(answer: T) => T;

let filter: ScreenFilter = (answer) => answer;

/** Registers the host's strip for the answers of an untrusted origin. */
export function setUntrustedScreenFilter(next: ScreenFilter): void {
  filter = next;
}

/** `answer` as it may be drawn: untouched from a trusted origin, through the host's strip otherwise. */
export function asAnswered<T>(answer: T, trusted: boolean): T {
  return trusted ? answer : filter(answer);
}
