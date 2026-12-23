package io.mateu.uidl.data;

import io.mateu.uidl.annotations.Experimental;
import io.mateu.uidl.fluent.Component;
import lombok.Builder;

/**
 * A side-by-side comparison of two values (e.g. two periods, plans or options): a {@code title}, a
 * left and right label+value, and a {@code delta} with a {@code trend} ({@code "up"} / {@code
 * "down"} / {@code "flat"}) between them. The delta draws an arrow and a colour only for a real
 * trend; {@code lowerIsBetter} swaps the colour. Design-system neutral, dark-mode aware.
 */
@Builder
public record ComparisonCard(
    String id,
    String title,
    String leftLabel,
    String leftValue,
    String rightLabel,
    String rightValue,
    String delta,
    String trend,
    String style,
    String cssClasses,
    /**
     * For a comparison that is good when it falls (cost, errors, waiting time): the delta keeps its
     * arrow and swaps its color, as {@code MetricCard.lowerIsBetter}.
     */
    @Experimental("KPI direction (since 3.5)") boolean lowerIsBetter)
    implements Component {

  /** The shape before {@code lowerIsBetter}, kept so code compiled against it keeps linking. */
  public ComparisonCard(
      String id,
      String title,
      String leftLabel,
      String leftValue,
      String rightLabel,
      String rightValue,
      String delta,
      String trend,
      String style,
      String cssClasses) {
    this(
        id,
        title,
        leftLabel,
        leftValue,
        rightLabel,
        rightValue,
        delta,
        trend,
        style,
        cssClasses,
        false);
  }
}
