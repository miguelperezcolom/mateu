// Wizards: fields marked `@step(n)` are the steps; `@wizardCompletionAction("Finish")` marks the
// method that completes it (the LAST step is then the read-only result screen).

export interface WizardDisplay {
  skip?: "on" | "off" | "disabled";
  /** The "Save" button of a draftable wizard. */
  saveDraft?: "on" | "off" | "disabled";
  /** The "Save and close" button of a draftable wizard. */
  saveAndClose?: "on" | "off" | "disabled";
}

/**
 * A wizard that can be saved half-way and resumed (Java's Draftable): declaring `saveDraft` adds "Save" and "Save and
 * close" to every step but the result. The state is bound but NOT validated: a draft may be incomplete. Its answer is
 * the response (nothing = a "Draft saved" message).
 */
export interface Draftable {
  saveDraft(): unknown;
  /** Where "Save and close" goes after saving: a route navigates there, nothing lands on "/", a Message replaces the
   *  "Draft saved" one (then "/"), a UICommand or anything else is the answer. */
  closeDraft?(): unknown;
  /** The step (1-based) a wizard opened afresh resumes on: the one the user left. */
  resumeStep?(): number | null | undefined | Promise<number | null | undefined>;
}

export abstract class Wizard {
  static readonly mateuPageType = "process";

  /** The title of step `step` (1-based) in the progress indicator. */
  stepTitle(_step: number): string | undefined {
    return undefined;
  }
  /** Whether a step applies (branching): skipped both ways when it does not. */
  stepApplies(_step: number): boolean {
    return true;
  }
  stepSkippable(_step: number): boolean {
    return false;
  }
  /** A non-null answer vetoes the move and is the response. */
  beforeStepNavigate(_from: number, _to: number): unknown {
    return undefined;
  }
  onNext(_from: number, _to: number): void {}
  /** Run by Finish when no @wizardCompletionAction is declared. */
  complete(): unknown {
    return undefined;
  }
  display(): WizardDisplay {
    return {};
  }
}

export function isWizard(cls: Function | undefined): boolean {
  return !!cls && cls.prototype instanceof Wizard;
}
