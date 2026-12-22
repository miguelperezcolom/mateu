package io.mateu.apptemplates.common.contract;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import java.util.Collection;
import java.util.List;

/** Who may do something: any of {@code roles}. The backend enforces it; the UI only mirrors it. */
@JsonIgnoreProperties(ignoreUnknown = true)
public record AccessSpec(List<String> roles) {

  public AccessSpec {
    roles = roles == null ? List.of() : List.copyOf(roles);
  }

  /** Whether a caller holding {@code callerRoles} may — an empty rule lets everyone in. */
  public boolean allows(Collection<String> callerRoles) {
    return roles.isEmpty() || roles.stream().anyMatch(callerRoles::contains);
  }

  public static boolean allows(AccessSpec access, Collection<String> callerRoles) {
    return access == null || access.allows(callerRoles);
  }
}
