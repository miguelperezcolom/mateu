package io.mateu.demo.fieldservice;

import io.mateu.uidl.annotations.Stereotype;
import io.mateu.uidl.data.FieldStereotype;
import io.mateu.uidl.interfaces.Identifiable;

/** A spare part or consumable of the catalogue (read-only on the device). */
public record Product(
    String id,
    String name,
    String category,
    @Stereotype(FieldStereotype.money) double price,
    int stock)
    implements Identifiable {

  @Override
  public String toString() {
    return name;
  }
}
