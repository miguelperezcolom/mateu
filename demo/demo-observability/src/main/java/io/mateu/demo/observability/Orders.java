package io.mateu.demo.observability;

import io.mateu.uidl.annotations.Title;
import java.time.LocalDateTime;
import java.util.List;

/** The orders placed — read with one query (a JDBC span under the route load's trace). */
@Title("Orders")
public class Orders {

  List<OrderRow> placed = load();

  static List<OrderRow> load() {
    return Backend.get().orders().stream()
        .map(
            r ->
                new OrderRow(
                    ((Number) r.get("ID")).intValue(),
                    (String) r.get("SKU"),
                    (String) r.get("NAME"),
                    ((Number) r.get("QUANTITY")).intValue(),
                    r.get("PLACED_AT") == null
                        ? null
                        : ((java.sql.Timestamp) r.get("PLACED_AT")).toLocalDateTime()))
        .toList();
  }

  record OrderRow(int id, String sku, String product, int quantity, LocalDateTime placedAt) {}
}
