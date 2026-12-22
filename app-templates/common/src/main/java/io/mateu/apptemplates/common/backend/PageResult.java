package io.mateu.apptemplates.common.backend;

import java.util.List;

/** The list envelope of binding v1: {@code {"items": [...], "total": n}}. */
public record PageResult<T>(List<T> items, long total) {

  public PageResult {
    items = items == null ? List.of() : List.copyOf(items);
  }
}
