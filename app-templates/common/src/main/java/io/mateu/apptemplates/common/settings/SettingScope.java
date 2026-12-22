package io.mateu.apptemplates.common.settings;

import io.mateu.uidl.interfaces.Identifiable;

/**
 * A level a setting can be set at (contract resource {@code setting-scopes}), most general first;
 * {@code parent} is the level above.
 */
public record SettingScope(String id, String label, ScopeKind kind, String parent)
    implements Identifiable {

  public enum ScopeKind {
    instance,
    organization,
    team,
    user
  }

  @Override
  public String toString() {
    return label;
  }
}
