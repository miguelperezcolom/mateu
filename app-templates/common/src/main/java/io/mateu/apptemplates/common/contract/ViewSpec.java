package io.mateu.apptemplates.common.contract;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import java.util.Map;

/** A read-only computed answer: {@code GET /views/{view}?{params}}. */
@JsonIgnoreProperties(ignoreUnknown = true)
public record ViewSpec(
    String name,
    String title,
    String description,
    Map<String, FieldSpec> params,
    Map<String, FieldSpec> shape,
    AccessSpec access) {

  public ViewSpec {
    params = params == null ? Map.of() : params;
    shape = shape == null ? Map.of() : shape;
  }
}
