// Supply the state and actions for guided-process-page in routes.yaml.
import { action, Message } from "@mateu-io/server";

export class LoanRequest {
  artwork: string | null = null;
  borrower: string | null = null;
  exhibition: string | null = null;
  leaves: string | null = null;
  returns: string | null = null;
  insuranceValue: number | null = null;
  courier: string | null = null;

  @action()
  send() {
    return Message.success("Loan of “" + this.artwork + "” to " + this.borrower + " requested");
  }
}
