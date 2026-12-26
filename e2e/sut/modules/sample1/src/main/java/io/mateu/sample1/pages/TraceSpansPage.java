package io.mateu.sample1.pages;

import io.mateu.uidl.annotations.Lookup;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.Bar;
import io.mateu.uidl.data.ListingData;
import io.mateu.uidl.data.SearchRequest;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.Listing;
import io.mateu.uidl.interfaces.LookupLabelSupplier;
import java.util.List;
import java.util.Map;

/**
 * A trace as a waterfall: each row's {@link Bar} is a block on the trace's time axis, and its team
 * is an id drawn with its label.
 */
@UI("/trace-spans")
@Title("Checkout trace")
public class TraceSpansPage implements Listing<TraceSpansPage.Span>, LookupLabelSupplier {

  public record Span(String operation, @Lookup String teamId, Bar timeline) {}

  private static final Map<String, String> TEAMS = Map.of("t-1", "Storefront", "t-2", "Billing");

  @Override
  public ListingData<Span> search(SearchRequest request, HttpRequest httpRequest) {
    return ListingData.from(
        List.of(
            new Span("checkout", "t-1", new Bar(0, 6300, 6300, null, null)),
            new Span("reserve-stock", "t-1", new Bar(180, 1900, 6300, "success", "+180 ms · 1.9 s")),
            new Span("charge-payment", "t-2", new Bar(2593, 3707, 6300, "danger", "+2593 ms · 3.7 s")),
            new Span("retry", "t-9", new Bar(4100, 900, 6300, "warning", "+4100 ms · 0.9 s"))));
  }

  @Override
  public String label(String fieldName, Object id, HttpRequest httpRequest) {
    return TEAMS.get(String.valueOf(id));
  }
}
