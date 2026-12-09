package com.example.bank;

import io.mateu.uidl.annotations.Button;
import io.mateu.uidl.annotations.Help;
import io.mateu.uidl.annotations.ReadOnly;
import io.mateu.uidl.annotations.StepUp;
import io.mateu.uidl.annotations.Stereotype;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.data.FieldStereotype;
import io.mateu.uidl.data.Message;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import java.math.BigDecimal;

/**
 * A transfer: sending money asks the user to confirm who they are first. {@code @StepUp} is the whole
 * declaration — Mateu holds the action until the user types a code from their authenticator app, and
 * the proof it then issues is good for this transfer only (this payee, this amount), once, for two
 * minutes.
 */
@Title("New transfer")
public class Transfer {

  @ReadOnly
  @Stereotype(FieldStereotype.money)
  BigDecimal balance = Accounts.balance();

  @NotEmpty
  @Help("The IBAN of the account that receives the money")
  String payee = "ES91 2100 0418 4502 0005 1332";

  @NotNull
  @DecimalMin("0.01")
  @Stereotype(FieldStereotype.money)
  BigDecimal amount = new BigDecimal("150.00");

  @Button
  @StepUp(maxAge = "PT2M", method = "totp")
  public Object send() {
    Accounts.transfer(payee, amount);
    balance = Accounts.balance();
    return new Message("Sent " + amount + " € to " + payee);
  }
}
