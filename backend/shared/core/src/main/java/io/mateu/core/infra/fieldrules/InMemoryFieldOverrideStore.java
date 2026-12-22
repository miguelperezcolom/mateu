package io.mateu.core.infra.fieldrules;

import io.mateu.uidl.annotations.Experimental;
import io.mateu.uidl.data.FieldOverride;
import io.mateu.uidl.interfaces.FieldOverrideStore;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * A {@link FieldOverrideStore} in memory, for tests, samples and prototypes: register an instance
 * as a bean and set the rules with {@link #required}, {@link #visible} and {@link #readOnly} (each
 * attribute on its own; {@code null} clears it). Thread-safe. A real app keeps its rules in its own
 * table — (scope, view, field, three nullable booleans) — behind the same interface.
 */
@Experimental("field rules by scope (since 3.4)")
public final class InMemoryFieldOverrideStore implements FieldOverrideStore {

  private record Key(String scope, String viewId, String fieldId) {}

  private final Map<Key, FieldOverride> entries = new ConcurrentHashMap<>();

  @Override
  public List<FieldOverride> overrides(String viewId, List<String> scopeChain) {
    var out = new ArrayList<FieldOverride>();
    entries.forEach(
        (key, value) -> {
          if (key.viewId().equals(viewId) && scopeChain.contains(key.scope())) {
            out.add(value);
          }
        });
    return out;
  }

  /**
   * In {@code scope}, the field is required ({@code true}), optional ({@code false}) or as below.
   */
  public InMemoryFieldOverrideStore required(
      String scope, String viewId, String fieldId, Boolean required) {
    return update(scope, viewId, fieldId, 0, required);
  }

  /** In {@code scope}, the field is shown ({@code true}), hidden ({@code false}) or as below. */
  public InMemoryFieldOverrideStore visible(
      String scope, String viewId, String fieldId, Boolean visible) {
    return update(scope, viewId, fieldId, 1, visible);
  }

  /**
   * In {@code scope}, the field is read-only ({@code true}), editable ({@code false}) or as below.
   */
  public InMemoryFieldOverrideStore readOnly(
      String scope, String viewId, String fieldId, Boolean readOnly) {
    return update(scope, viewId, fieldId, 2, readOnly);
  }

  /** Forgets everything {@code scope} says about the field. */
  public InMemoryFieldOverrideStore clear(String scope, String viewId, String fieldId) {
    entries.remove(new Key(scope, viewId, fieldId));
    return this;
  }

  /** Forgets every rule. */
  public InMemoryFieldOverrideStore clearAll() {
    entries.clear();
    return this;
  }

  private InMemoryFieldOverrideStore update(
      String scope, String viewId, String fieldId, int attribute, Boolean value) {
    var key = new Key(scope, viewId, fieldId);
    entries.compute(
        key,
        (k, current) -> {
          var required = current != null ? current.required() : null;
          var visible = current != null ? current.visible() : null;
          var readOnly = current != null ? current.readOnly() : null;
          switch (attribute) {
            case 0 -> required = value;
            case 1 -> visible = value;
            default -> readOnly = value;
          }
          return required == null && visible == null && readOnly == null
              ? null
              : new FieldOverride(scope, fieldId, required, visible, readOnly);
        });
    return this;
  }
}
