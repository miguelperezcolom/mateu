package io.mateu.uidl.data;

import io.mateu.uidl.annotations.Experimental;
import lombok.Builder;

/**
 * An entry of a {@link MatrixGrid}'s legend: what a tone means as a cell's {@code fill} or as its
 * {@code mark} (the ring).
 */
@Experimental("matrix grid wave 2 (since 3.0)")
@Builder
public record MatrixLegendItem(String label, String tone, MatrixLegendKind kind) {

  public static MatrixLegendItem fill(String label, String tone) {
    return new MatrixLegendItem(label, tone, MatrixLegendKind.fill);
  }

  public static MatrixLegendItem mark(String label, String tone) {
    return new MatrixLegendItem(label, tone, MatrixLegendKind.mark);
  }
}
