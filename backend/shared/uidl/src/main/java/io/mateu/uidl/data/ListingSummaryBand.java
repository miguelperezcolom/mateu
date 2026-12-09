package io.mateu.uidl.data;

import io.mateu.uidl.annotations.Experimental;
import java.util.List;
import lombok.Builder;
import lombok.Singular;

/**
 * The always-visible summary band of a listing ({@code @Summary}): one line per key, returned with
 * every page so it follows the filters. Since 3.0.23.
 */
@Builder
@Experimental("listing summary band (3.0.23)")
public record ListingSummaryBand(@Singular List<SummaryLine> lines) {
  public ListingSummaryBand {
    lines = lines != null ? lines : List.of();
  }
}
