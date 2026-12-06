// Wizards: fields marked `@step(n)` are the steps; `@wizardCompletionAction("Finish")` marks the
// method that completes it (the LAST step is then the read-only result screen).

export interface WizardDisplay {
  skip?: "on" | "off" | "disabled";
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
