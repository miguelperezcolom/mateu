package io.mateu.apptemplates.common.backend.memory;

import java.util.Map;

/**
 * What an in-memory action does to one record: answer the record as it is afterwards (or the same
 * one) and a message. Throw a {@code BackendException} to refuse — in a selection the refusal
 * becomes that record's failure reason.
 */
@FunctionalInterface
public interface ItemAction<T> {

  Outcome<T> apply(T item, Map<String, Object> input);

  record Outcome<T>(T item, String message) {}

  static <T> Outcome<T> done(T item, String message) {
    return new Outcome<>(item, message);
  }
}
