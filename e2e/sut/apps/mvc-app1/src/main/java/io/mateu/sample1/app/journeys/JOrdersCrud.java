package io.mateu.sample1.app.journeys;

import io.mateu.core.infra.declarative.orchestrators.crud.AutoCrud;
import io.mateu.uidl.annotations.Hidden;
import io.mateu.uidl.annotations.Subresource;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.interfaces.CrudStore;
import io.mateu.uidl.interfaces.Identifiable;
import jakarta.validation.constraints.NotEmpty;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.concurrent.CopyOnWriteArrayList;

/**
 * Orders whose record has a list of its own (tests/journeys/child-lists.spec.ts): the lines of the
 * order, empty while the order is being created.
 */
@UI("/j/orders")
@Title("Journey orders")
public class JOrdersCrud extends AutoCrud<JOrdersCrud.Order> {

  public static class Order implements Identifiable {
    @Hidden public String id;
    @NotEmpty public String customer;

    @Subresource(context = "orderId=id")
    public JLinesCrud lines;

    public Order() {}

    Order(String id, String customer) {
      this.id = id;
      this.customer = customer;
    }

    @Override
    public String id() {
      return id;
    }

    @Override
    public String toString() {
      return customer;
    }
  }

  static final List<Order> ORDERS = new CopyOnWriteArrayList<>();

  static {
    reset();
  }

  static void reset() {
    ORDERS.clear();
    ORDERS.add(new Order("O-1", "Ada"));
    ORDERS.add(new Order("O-2", "Leo"));
  }

  @Override
  public CrudStore<Order> store() {
    return new CrudStore<>() {
      @Override
      public Optional<Order> findById(String id) {
        return ORDERS.stream().filter(o -> o.id.equals(id)).findFirst();
      }

      @Override
      public String save(Order order) {
        if (order.id == null || order.id.isBlank()) {
          order.id = "O-" + (ORDERS.size() + 1);
          ORDERS.add(order);
        } else {
          ORDERS.replaceAll(o -> o.id.equals(order.id) ? order : o);
        }
        return order.id;
      }

      @Override
      public List<Order> findAll() {
        return new ArrayList<>(ORDERS);
      }

      @Override
      public void deleteAllById(List<String> ids) {
        ORDERS.removeIf(o -> ids.contains(o.id));
      }
    };
  }
}
