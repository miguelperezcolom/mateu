package io.mateu.apptemplates.common.contract;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import java.util.Map;

/** A read-only sub-collection of a record: {@code GET /{resource}/{key}/{child}}. */
@JsonIgnoreProperties(ignoreUnknown = true)
public record ChildSpec(String name, String entity, String title, Map<String, FieldSpec> fields) {

  public ChildSpec {
    fields = fields == null ? Map.of() : fields;
  }
}
