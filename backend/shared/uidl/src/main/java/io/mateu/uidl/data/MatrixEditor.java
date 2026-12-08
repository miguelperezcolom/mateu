package io.mateu.uidl.data;

import io.mateu.uidl.annotations.Experimental;
import lombok.Builder;

/**
 * How the cells of a {@link MatrixRow} or {@link MatrixColumn} are edited: {@code type} {@code
 * integer} (whole numbers), {@code number} (decimals with a dot) or {@code text}; {@code min}/
 * {@code max} bound a number (inclusive), {@code step} is the keyboard step. A value the editor
 * refuses is never recorded — typed or pasted.
 */
@Builder
@Experimental("matrix grid wave 2 (since 3.0)")
public record MatrixEditor(String type, Double min, Double max, Double step) {

  public static MatrixEditor integer() {
    return new MatrixEditor("integer", null, null, null);
  }

  public static MatrixEditor integer(Integer min, Integer max) {
    return new MatrixEditor(
        "integer",
        min == null ? null : min.doubleValue(),
        max == null ? null : max.doubleValue(),
        1d);
  }

  public static MatrixEditor number() {
    return new MatrixEditor("number", null, null, null);
  }

  public static MatrixEditor text() {
    return new MatrixEditor("text", null, null, null);
  }
}
