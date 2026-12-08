package io.mateu.uidl.data;

import io.mateu.uidl.annotations.Experimental;
import java.util.List;
import lombok.Builder;
import lombok.Singular;

/** One line of a summary band: what it stands for ({@code EUR}) and its values. Since 3.0.23. */
@Builder
@Experimental("listing summary band (3.0.23)")
public record SummaryLine(String label, @Singular List<SummaryValue> values) {
  public SummaryLine {
    values = values != null ? values : List.of();
  }
}
