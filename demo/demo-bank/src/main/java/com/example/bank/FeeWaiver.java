package com.example.bank;

import io.mateu.uidl.annotations.Button;
import io.mateu.uidl.annotations.Help;
import io.mateu.uidl.annotations.StepUp;
import io.mateu.uidl.annotations.Stereotype;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.data.FieldStereotype;
import io.mateu.uidl.data.Message;
import io.mateu.uidl.security.StepUpApproval;
import java.math.BigDecimal;

/**
 * A supervisor override: waiving a fee is not something the signed-in user may do alone. {@code
 * StepUp(method = "supervisor-pin", roles = "supervisor")} — Mateu's built-in PIN override — holds
 * the action until another user who holds the {@code supervisor} role types their own user id and
 * PIN in the prompt (demo: {@value DemoStepUp#SUPERVISOR} / {@value DemoStepUp#SUPERVISOR_PIN}). A caller who holds the role
 * would not be asked. The action receives who approved it, and the audit trail records it.
 */
@Title("Fee waiver")
public class FeeWaiver {

  @Help("Demo: approve as user \"lucia\", PIN 2468 (demo only)")
  String movement = "Card maintenance fee — March";

  @Stereotype(FieldStereotype.money)
  BigDecimal fee = new BigDecimal("12.00");

  @Button
  @StepUp(method = "supervisor-pin", roles = "supervisor")
  public Object waive(StepUpApproval approval) {
    var by = approval != null ? ", approved by " + approval.userId() : "";
    return new Message("Waived " + fee + " € (" + movement + ")" + by);
  }
}
