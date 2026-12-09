package com.example.bank;

import io.mateu.uidl.annotations.RangeFilter;
import io.mateu.uidl.annotations.Stereotype;
import io.mateu.uidl.data.FieldStereotype;
import io.mateu.uidl.interfaces.Identifiable;
import java.time.LocalDate;

/** A movement of the account: what the saved views of the Movements listing filter. */
public record Movement(
    String id,
    LocalDate date,
    String concept,
    MovementKind kind,
    @RangeFilter @Stereotype(FieldStereotype.money) double amount)
    implements Identifiable {

  public enum MovementKind {
    CARD,
    TRANSFER,
    DIRECT_DEBIT,
    SALARY
  }
}
