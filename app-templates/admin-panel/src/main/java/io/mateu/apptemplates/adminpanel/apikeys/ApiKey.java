package io.mateu.apptemplates.adminpanel.apikeys;

import io.mateu.apptemplates.common.identity.UserOptions;
import io.mateu.uidl.annotations.HiddenInList;
import io.mateu.uidl.annotations.Label;
import io.mateu.uidl.annotations.Lookup;
import io.mateu.uidl.annotations.ReadOnly;
import io.mateu.uidl.annotations.Status;
import io.mateu.uidl.annotations.StatusMapping;
import io.mateu.uidl.data.StatusType;
import io.mateu.uidl.interfaces.Identifiable;
import jakarta.validation.constraints.NotEmpty;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;

/** An API key (contract resource {@code api-keys}). Only its prefix is ever shown after creation. */
public record ApiKey(
    String id,
    @NotEmpty String name,
    // @HiddenInList: a listing column shows a lookup's raw id, not its label (gap, see README)
    @HiddenInList @Lookup(search = UserOptions.class, label = UserOptions.class) String owner,
    List<KeyScope> scopes,
    @ReadOnly String prefix,
    @ReadOnly
        @Status(
            defaultStatus = StatusType.NONE,
            mappings = {
              @StatusMapping(from = "ACTIVE", to = StatusType.SUCCESS),
              @StatusMapping(from = "REVOKED", to = StatusType.NONE)
            })
        KeyStatus status,
    @Label("Expires on") LocalDate expiresOn,
    @ReadOnly @HiddenInList LocalDateTime createdAt,
    @ReadOnly @Label("Last used") LocalDateTime lastUsedAt)
    implements Identifiable {

  public enum KeyScope {
    read,
    write,
    admin
  }

  public enum KeyStatus {
    ACTIVE,
    REVOKED
  }

  public ApiKey revoked() {
    return new ApiKey(id, name, owner, scopes, prefix, KeyStatus.REVOKED, expiresOn, createdAt, lastUsedAt);
  }

  @Override
  public String toString() {
    return name != null && !name.isBlank() ? name : "New API key";
  }
}
