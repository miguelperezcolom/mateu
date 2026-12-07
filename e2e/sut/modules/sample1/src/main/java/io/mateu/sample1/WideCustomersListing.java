package io.mateu.sample1;

import io.mateu.uidl.annotations.Trigger;
import io.mateu.uidl.annotations.TriggerType;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.ListingData;
import io.mateu.uidl.data.Page;
import io.mateu.uidl.data.SearchRequest;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.Listing;
import io.mateu.uidl.interfaces.Searchable;
import java.util.List;

/**
 * A single-line listing with a numeric first column and eight text columns, one of them holding a
 * LONG value — the shape of a field report on 3.0.19 (a customers listing): the long name grew its
 * column until the last one was cut off with no visible scroll, the numeric column's header sat
 * left of its right-aligned values and the search bar was not flush with the table. Every renderer
 * must keep the columns inside the card (the long value cut with an ellipsis, its full text in the
 * tooltip), align each header like its values and line the search bar up with the table.
 */
@UI("/wide-customers")
@Trigger(type = TriggerType.OnLoad, actionId = "search")
public class WideCustomersListing implements Listing<WideCustomersListing.Row>, Searchable {

  public record Row(
      Long agentId,
      String name,
      String billingName,
      String cif,
      String status,
      String distribution,
      String group,
      String brand,
      String market) {}

  static final List<Row> ROWS =
      List.of(
          new Row(254L, "123", "ESTEC B2C", null, "ON", "B2B", "Direct sales", "Estec", "Spain"),
          new Row(465L, "1. FACULTAD DE DERECHO. UNIVERSIDAD AUTÓNOMA DE MADRID",
              "1. Facultad de Derecho. Universidad Autónoma de Madrid", "CIF UAM: Q-2818013A", "ON",
              "B2B", "Universities and public institutions", "Estec", "Spain"),
          new Row(42L, "24x7rooms.com", "24x7rooms.com", null, "ON", "B2B", "Wholesalers",
              "Estec", "United Arab Emirates"),
          new Row(222L, "2erre Organizzazioni snc", "2erre Organizzazioni snc", null, "ON", "B2B",
              "Travel agencies", "Estec", "Italy"),
          new Row(684L, "3A Tours srl", "3A Tours srl", null, "OFF", "B2C", "Travel agencies",
              "Estec", "Italy"));

  @Override
  public ListingData<Row> search(SearchRequest request, HttpRequest httpRequest) {
    return new ListingData<>(new Page<>("", ROWS.size(), 0, ROWS.size(), ROWS));
  }
}
