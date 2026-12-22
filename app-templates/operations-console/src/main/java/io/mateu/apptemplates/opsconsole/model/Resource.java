package io.mateu.apptemplates.opsconsole.model;

import io.mateu.apptemplates.common.identity.TeamOptions;
import io.mateu.uidl.annotations.HiddenInList;
import io.mateu.uidl.annotations.Label;
import io.mateu.uidl.annotations.Lookup;
import io.mateu.uidl.annotations.ReadOnly;
import io.mateu.uidl.annotations.Status;
import io.mateu.uidl.annotations.StatusMapping;
import io.mateu.uidl.annotations.Stereotype;
import io.mateu.uidl.data.FieldStereotype;
import io.mateu.uidl.data.StatusType;
import io.mateu.uidl.interfaces.Identifiable;
import jakarta.validation.constraints.NotEmpty;
import java.time.LocalDateTime;
import java.util.List;

/** Something that can run (contract resource {@code resources}). */
public record Resource(
    @NotEmpty @Label("Key") String id,
    @NotEmpty String name,
    ResourceKind kind,
    String version,
    // a listing column shows a lookup's raw id, not its label (gap, see the admin panel's README)
    @HiddenInList @Lookup(search = TeamOptions.class, label = TeamOptions.class) String owner,
    @ReadOnly
        @Status(
            defaultStatus = StatusType.NONE,
            mappings = {
              @StatusMapping(from = "ACTIVE", to = StatusType.SUCCESS),
              @StatusMapping(from = "PAUSED", to = StatusType.WARNING),
              @StatusMapping(from = "DEPRECATED", to = StatusType.NONE)
            })
        ResourceStatus status,
    @HiddenInList @Stereotype(FieldStereotype.textarea) String description,
    @HiddenInList List<String> tags,
    @ReadOnly @Label("Runs (24 h)") int runs24h,
    @ReadOnly @Label("Failure rate") double failureRate,
    @ReadOnly @HiddenInList @Label("Updated") LocalDateTime updatedAt)
    implements Identifiable {

  public enum ResourceKind {
    workflow,
    job,
    service,
    agent,
    connector
  }

  public enum ResourceStatus {
    ACTIVE,
    PAUSED,
    DEPRECATED
  }

  public Resource withStatus(ResourceStatus newStatus, LocalDateTime at) {
    return new Resource(id, name, kind, version, owner, newStatus, description, tags, runs24h, failureRate, at);
  }

  public Resource withFigures(int runs, double rate) {
    return new Resource(id, name, kind, version, owner, status, description, tags, runs, rate, updatedAt);
  }

  @Override
  public String toString() {
    return name != null && !name.isBlank() ? name : "New resource";
  }
}
