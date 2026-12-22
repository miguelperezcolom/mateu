package io.mateu.apptemplates.common.identity;

import io.mateu.uidl.annotations.Lookup;
import io.mateu.uidl.annotations.ReadOnly;
import io.mateu.uidl.annotations.Stereotype;
import io.mateu.uidl.data.FieldStereotype;
import io.mateu.uidl.interfaces.Identifiable;
import jakarta.validation.constraints.NotEmpty;

/** A team (contract resource {@code teams}): a group of users with a lead. */
public record Team(
    String id,
    @NotEmpty String name,
    @Stereotype(FieldStereotype.textarea) String description,
    @Lookup(search = UserOptions.class, label = UserOptions.class) String lead,
    @ReadOnly int members)
    implements Identifiable {

  @Override
  public String toString() {
    return name != null && !name.isBlank() ? name : "New team";
  }
}
