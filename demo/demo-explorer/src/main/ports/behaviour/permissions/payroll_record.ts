// Let the server apply the caller’s roles to the record and its actions.
import { button, disabledUnless, eyesOnly, Message, readOnlyUnless, title, ui } from "@mateu-io/server";

@ui("permissions")
@title("Payroll record")
export class PayrollRecord {
  employee = "Ada Lovelace";
  @readOnlyUnless({ roles: ["manager"] }) department = "Engineering";
  @eyesOnly({ roles: ["staff", "manager"] }) internalNotes = "Prefers async stand-ups";
  @eyesOnly({ roles: ["manager"] }) salary = 72000;

  @button("Approve raise")
  @disabledUnless({ roles: ["manager"] })
  approveRaise() { return new Message("Raise approved for " + this.employee); }
}
