package io.mateu.sample1;

import io.mateu.uidl.annotations.Menu;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.annotations.Toolbar;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.ListingData;
import io.mateu.uidl.data.Message;
import io.mateu.uidl.data.SearchRequest;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.Listing;
import io.mateu.uidl.interfaces.Navigable;
import java.util.List;

/**
 * An app shell whose menu holds a navigable listing of orders. The order's page has a toolbar
 * button of its own ({@code action-on-view-addNote}): it must work whether the page was opened from
 * a row of the listing or by its URL (a reload, a shared link).
 */
@UI("/deep-shop")
@Title("Deep shop")
public class DeepLinkShopApp {

  @Menu ShopOrders orders;

  public record OrderRow(String id, String customer) {}

  /** The record page: its own fields and a toolbar action, no getters. */
  @Title("Order")
  public static class OrderPage {
    public String id;
    public String customer;

    public OrderPage() {}

    OrderPage(String id, String customer) {
      this.id = id;
      this.customer = customer;
    }

    @Toolbar
    public Message addNote() {
      return Message.success("Note added to order " + id);
    }
  }

  @Title("Orders")
  public static class ShopOrders implements Listing<OrderRow>, Navigable<OrderPage, String> {

    static final List<OrderRow> ROWS =
        List.of(new OrderRow("1001", "Acme"), new OrderRow("1002", "Globex"));

    @Override
    public ListingData<OrderRow> search(SearchRequest request, HttpRequest httpRequest) {
      return ListingData.from(ROWS);
    }

    @Override
    public OrderPage view(String id, HttpRequest httpRequest) {
      return ROWS.stream()
          .filter(row -> row.id().equals(id))
          .findFirst()
          .map(row -> new OrderPage(row.id(), row.customer()))
          .orElseThrow();
    }
  }
}
