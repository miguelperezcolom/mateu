package com.example.datacatalog.ui;

import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.data.ListingData;
import io.mateu.uidl.data.SearchRequest;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.Listing;
import io.mateu.uidl.interfaces.Searchable;
import java.util.ArrayList;
import java.util.List;

/** A sample of the rows of a data extension (made-up contacts). */
@Title("Records")
public class RecordsList implements Listing<RecordsList.Row>, Searchable {

  public record Row(String contactKey, String email, String country, String lastBooking) {}

  static final List<Row> SAMPLE = sample();

  private static List<Row> sample() {
    var countries = List.of("ES", "UK", "DE", "FR", "IT", "US", "MX", "NL");
    var rows = new ArrayList<Row>();
    for (int i = 1; i <= 60; i++) {
      rows.add(
          new Row(
              String.format("C%07d", 1000 + i * 37),
              "contact" + i + "@example.com",
              countries.get(i % countries.size()),
              String.format("2026-%02d-%02d", 1 + i % 12, 1 + i % 28)));
    }
    return rows;
  }

  @Override
  public ListingData<Row> search(SearchRequest request, HttpRequest httpRequest) {
    var text = request.searchText() == null ? "" : request.searchText().toLowerCase();
    return ListingData.from(
        SAMPLE.stream().filter(r -> r.toString().toLowerCase().contains(text)).toList());
  }
}
