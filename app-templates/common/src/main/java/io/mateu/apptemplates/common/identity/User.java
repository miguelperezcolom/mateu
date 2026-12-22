package io.mateu.apptemplates.common.identity;

import io.mateu.uidl.annotations.HiddenInList;
import io.mateu.uidl.annotations.Label;
import io.mateu.uidl.annotations.Lookup;
import io.mateu.uidl.annotations.ReadOnly;
import io.mateu.uidl.annotations.Status;
import io.mateu.uidl.annotations.StatusMapping;
import io.mateu.uidl.data.StatusType;
import io.mateu.uidl.interfaces.Identifiable;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotEmpty;
import java.time.LocalDateTime;
import java.util.List;

/**
 * A user (contract resource {@code users}). A new user starts INVITED — creating one is inviting
 * them; suspend and reactivate are actions, so the status is read-only in the form.
 */
public record User(
    String id,
    @NotEmpty String name,
    @NotEmpty @Email String email,
    @ReadOnly
        @Status(
            defaultStatus = StatusType.NONE,
            mappings = {
              @StatusMapping(from = "ACTIVE", to = StatusType.SUCCESS),
              @StatusMapping(from = "INVITED", to = StatusType.INFO),
              @StatusMapping(from = "SUSPENDED", to = StatusType.WARNING)
            })
        UserStatus status,
    @Lookup(search = RoleOptions.class, label = RoleOptions.class) List<String> roles,
    // @HiddenInList: a listing column shows a lookup's raw id, not its label (gap, see README)
    @HiddenInList @Lookup(search = TeamOptions.class, label = TeamOptions.class) String team,
    @ReadOnly @Label("Last sign-in") LocalDateTime lastSignInAt,
    @ReadOnly @HiddenInList LocalDateTime createdAt)
    implements Identifiable {

  public enum UserStatus {
    ACTIVE,
    INVITED,
    SUSPENDED
  }

  public User withStatus(UserStatus newStatus) {
    return new User(id, name, email, newStatus, roles, team, lastSignInAt, createdAt);
  }

  @Override
  public String toString() {
    return name != null && !name.isBlank() ? name : "New user";
  }
}
