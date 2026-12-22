package io.mateu.apptemplates.common.identity;

import io.mateu.uidl.annotations.HiddenInList;
import io.mateu.uidl.annotations.Label;
import io.mateu.uidl.annotations.ReadOnly;
import io.mateu.uidl.annotations.Stereotype;
import io.mateu.uidl.data.FieldStereotype;
import io.mateu.uidl.interfaces.Identifiable;
import jakarta.validation.constraints.NotEmpty;
import java.util.List;

/** A role (contract resource {@code roles}): a name and the permissions it grants. */
public record Role(
    String id,
    @NotEmpty String name,
    @Stereotype(FieldStereotype.textarea) String description,
    @HiddenInList List<String> permissions,
    @ReadOnly @Label("Built in") boolean builtIn,
    @ReadOnly int members)
    implements Identifiable {

  @Override
  public String toString() {
    return name != null && !name.isBlank() ? name : "New role";
  }
}
