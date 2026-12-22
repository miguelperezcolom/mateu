package io.mateu.apptemplates.common.contract;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import java.util.List;
import java.util.Map;

/**
 * An action of a resource. {@code targets}: {@code item} (one record), {@code selection} (the
 * checked rows, answered with a per-id report) and/or {@code collection} (no rows).
 */
@JsonIgnoreProperties(ignoreUnknown = true)
public record ActionSpec(
    String name,
    List<String> targets,
    String label,
    String description,
    boolean confirm,
    boolean audited,
    Map<String, FieldSpec> input,
    Map<String, FieldSpec> result,
    AccessSpec access) {

  public ActionSpec {
    targets = targets == null ? List.of() : List.copyOf(targets);
    input = input == null ? Map.of() : input;
    result = result == null ? Map.of() : result;
  }

  public boolean on(String target) {
    return targets.contains(target);
  }
}
