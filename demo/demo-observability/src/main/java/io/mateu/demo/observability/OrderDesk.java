package io.mateu.demo.observability;

import io.mateu.uidl.annotations.Action;
import io.mateu.uidl.annotations.Button;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.data.Message;

/**
 * Three actions, three stories for the video:
 *
 * <ul>
 *   <li><b>Check stock</b> — a downstream HTTP call + a query: one trace, browser to database;
 *   <li><b>Place order</b> — a reservation (HTTP) and an insert (JDBC);
 *   <li><b>Monthly report</b> — the server takes 2.5 s, the browser gives up after 1 s: the user sees
 *       a timeout, the renderer reports it to {@code /mateu/v3/client-log}, and the {@code
 *       client-error} line carries the trace id of the request that is still running on the server.
 * </ul>
 */
@Title("Order desk")
public class OrderDesk {

  String sku = "MUG-001";

  int quantity = 1;

  @Button
  Message checkStock() {
    int units = Backend.get().unitsInStock(sku);
    return new Message(units + " units of " + sku + " in stock");
  }

  @Button
  Message placeOrder() {
    var backend = Backend.get();
    try {
      backend.reserve(sku, quantity);
    } catch (RuntimeException e) {
      return new Message("Not enough " + sku + " in stock");
    }
    backend.place(sku, quantity);
    return new Message("Order placed: " + quantity + " × " + sku);
  }

  @Button
  @Action(timeoutMillis = 1000)
  Message monthlyReport() throws InterruptedException {
    Thread.sleep(2500);
    return new Message("Report ready");
  }
}
