package com.example.uis.basic;

import io.mateu.core.infra.declarative.orchestrators.crud.AutoCrud;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.interfaces.CrudStore;
import io.mateu.uidl.interfaces.Identifiable;
import java.util.List;
import java.util.Optional;

/** The orders of whom the page that embeds it says; its rows name that owner. */
@UI("/embeddedorders")
@Title("Orders")
public class EmbeddedOrders extends AutoCrud<EmbeddedOrders.Order> {

  String ownerId;

  public static EmbeddedOrders of(String ownerId) {
    var orders = new EmbeddedOrders();
    orders.ownerId = ownerId;
    return orders;
  }

  public record Order(String id, String name) implements Identifiable {}

  @Override
  public CrudStore<Order> store() {
    return new CrudStore<>() {
      @Override
      public Optional<Order> findById(String id) {
        return findAll().stream().findFirst();
      }

      @Override
      public String save(Order order) {
        return order.id();
      }

      @Override
      public List<Order> findAll() {
        return List.of(new Order("o1", "orders of " + ownerId));
      }

      @Override
      public void deleteAllById(List<String> selectedIds) {}
    };
  }
}
