package io.mateu.apptemplates.adminpanel.flags;

import io.mateu.uidl.annotations.EditableOnlyWhenCreating;
import io.mateu.uidl.annotations.HiddenInList;
import io.mateu.uidl.annotations.Label;
import io.mateu.uidl.annotations.ReadOnly;
import io.mateu.uidl.annotations.Stereotype;
import io.mateu.uidl.data.FieldStereotype;
import io.mateu.uidl.interfaces.Identifiable;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotEmpty;
import java.time.LocalDateTime;

/** A feature flag (contract resource {@code feature-flags}); its id is the key the code asks for. */
public record FeatureFlag(
    @EditableOnlyWhenCreating @NotEmpty @Label("Key") String id,
    @NotEmpty String name,
    @HiddenInList @Stereotype(FieldStereotype.textarea) String description,
    boolean enabled,
    @Min(0) @Max(100) @Label("Rollout %") int rolloutPercent,
    @ReadOnly @Label("Updated") LocalDateTime updatedAt)
    implements Identifiable {

  public FeatureFlag withEnabled(boolean on, LocalDateTime at) {
    return new FeatureFlag(id, name, description, on, rolloutPercent, at);
  }

  @Override
  public String toString() {
    return name != null && !name.isBlank() ? name : "New feature flag";
  }
}
