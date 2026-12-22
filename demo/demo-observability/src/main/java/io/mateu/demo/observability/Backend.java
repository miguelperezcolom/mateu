package io.mateu.demo.observability;

import java.util.List;
import java.util.Map;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

/**
 * What the screens call: the database (JDBC — the agent traces each query) and the inventory
 * service over HTTP (the agent traces the client call and the server side, and propagates the
 * trace). A static handle, because Mateu creates the view models per request.
 */
@Component
public class Backend {

  private static Backend instance;

  final JdbcTemplate jdbc;
  final RestClient inventory;

  Backend(JdbcTemplate jdbc, @Value("${server.port:8660}") int port) {
    this.jdbc = jdbc;
    this.inventory = RestClient.create("http://localhost:" + port + "/inventory");
    instance = this;
  }

  static Backend get() {
    return instance;
  }

  int unitsInStock(String sku) {
    var answer =
        inventory.get().uri("/stock/{sku}", sku).retrieve().body(Map.class);
    return answer == null ? 0 : ((Number) answer.get("units")).intValue();
  }

  void reserve(String sku, int quantity) {
    inventory.post().uri("/reserve/{sku}/{quantity}", sku, quantity).retrieve().toBodilessEntity();
  }

  void place(String sku, int quantity) {
    jdbc.update("insert into orders (sku, quantity) values (?, ?)", sku, quantity);
  }

  List<Map<String, Object>> orders() {
    return jdbc.queryForList(
        "select o.id, o.sku, s.name, o.quantity, o.placed_at from orders o"
            + " left join stock s on s.sku = o.sku order by o.id desc");
  }
}
