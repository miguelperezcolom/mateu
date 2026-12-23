package io.mateu.core.domain;

import io.mateu.uidl.interfaces.FieldOverrideStore;
import java.util.List;
import java.util.Map;

/** Test access to {@link FieldRuleOverrides}' merge, without a running Mateu. */
public final class FieldRuleOverridesTestAccess {

  private FieldRuleOverridesTestAccess() {}

  public static Map<String, FieldRuleOverrides.Resolved> resolve(
      FieldOverrideStore store, String viewId, List<String> chain) {
    return FieldRuleOverrides.resolve(List.of(store), viewId, chain);
  }
}
