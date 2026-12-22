package io.mateu.apptemplates.common.contract;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import java.util.List;
import java.util.Map;

/** One field of a contract resource, child, action input or view shape (design §4.1). */
@JsonIgnoreProperties(ignoreUnknown = true)
public record FieldSpec(
    String type,
    List<String> values,
    String ref,
    FieldSpec items,
    Map<String, FieldSpec> fields,
    boolean required,
    boolean readOnly,
    boolean search,
    boolean filter,
    boolean sort,
    boolean secret,
    String label,
    String description) {

  public FieldSpec {
    values = values == null ? List.of() : List.copyOf(values);
    fields = fields == null ? Map.of() : fields;
  }
}
