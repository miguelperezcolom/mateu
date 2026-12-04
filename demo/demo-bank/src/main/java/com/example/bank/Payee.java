package com.example.bank;

import io.mateu.uidl.annotations.EditableOnlyWhenCreating;
import io.mateu.uidl.interfaces.Identifiable;
import jakarta.validation.constraints.NotEmpty;

/** Someone the customer sends money to. */
public record Payee(
    @EditableOnlyWhenCreating @NotEmpty String id, @NotEmpty String name, @NotEmpty String iban)
    implements Identifiable {

  @Override
  public String toString() {
    return name != null && !name.isBlank() ? name : "New payee";
  }
}
