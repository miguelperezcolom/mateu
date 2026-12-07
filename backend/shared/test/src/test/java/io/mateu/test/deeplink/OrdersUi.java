package io.mateu.test.deeplink;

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

/** A navigable listing of orders whose record page has its own toolbar action. */
@UI("/orders")
@Title("Orders")
public class OrdersUi implements Listing<OrdersUi.OrderRow>, Navigable<OrdersUi.OrderPage, String> {

  public record OrderRow(String id, String customer) {}

  @Title("Order")
  public static class OrderPage {
    public String id;
    public String customer;
    public String note = "";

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

  @Override
  public ListingData<OrderRow> search(SearchRequest request, HttpRequest httpRequest) {
    return ListingData.from(List.of(new OrderRow("1001", "Acme"), new OrderRow("1002", "Globex")));
  }

  @Override
  public OrderPage view(String id, HttpRequest httpRequest) {
    return new OrderPage(id, "1001".equals(id) ? "Acme" : "Globex");
  }
}
