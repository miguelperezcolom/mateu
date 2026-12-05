package io.mateu.demo.drilldown;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * A tiny read-only sales API — three levels of data: customers, their orders, each order's lines.
 * What the YAML pages read through their sources ({@code specs/ui/sources.yaml}); in a real app this
 * is somebody's existing service.
 */
@RestController
@RequestMapping("/api")
public class SalesApi {

  public record Customer(String id, String name, String city, String segment) {}

  public record Order(String id, String customerId, String date, String status, BigDecimal total) {}

  public record Line(
      String id, String orderId, String product, int quantity, BigDecimal price, BigDecimal amount) {}

  static final List<Customer> CUSTOMERS =
      List.of(
          new Customer("acme", "ACME Corp", "Springfield", "Enterprise"),
          new Customer("globex", "Globex", "Cypress Creek", "Enterprise"),
          new Customer("initech", "Initech", "Austin", "Mid-market"));

  static final List<Order> ORDERS =
      List.of(
          new Order("1001", "acme", "2026-11-02", "Shipped", new BigDecimal("1240.00")),
          new Order("1002", "acme", "2026-11-19", "Open", new BigDecimal("310.50")),
          new Order("1003", "acme", "2026-12-01", "Open", new BigDecimal("89.90")),
          new Order("2001", "globex", "2026-10-28", "Shipped", new BigDecimal("5600.00")),
          new Order("2002", "globex", "2026-11-30", "Open", new BigDecimal("720.00")),
          new Order("3001", "initech", "2026-11-11", "Cancelled", new BigDecimal("45.00")));

  static final List<Line> LINES =
      List.of(
          line("1", "1001", "Anvil", 2, "500.00"),
          line("2", "1001", "Rocket skates", 1, "240.00"),
          line("1", "1002", "Bird seed", 30, "10.35"),
          line("1", "1003", "Giant magnet", 1, "89.90"),
          line("1", "2001", "Doomsday device", 1, "5000.00"),
          line("2", "2001", "Hammock", 4, "150.00"),
          line("1", "2002", "Hammock", 2, "360.00"),
          line("1", "3001", "Red stapler", 3, "15.00"));

  private static Line line(String id, String orderId, String product, int qty, String price) {
    var unit = new BigDecimal(price);
    return new Line(id, orderId, product, qty, unit, unit.multiply(BigDecimal.valueOf(qty)));
  }

  private static <T> Map<String, Object> page(List<T> content) {
    return Map.of("content", content, "totalElements", content.size());
  }

  @GetMapping("/customers")
  public Map<String, Object> customers() {
    return page(CUSTOMERS);
  }

  @GetMapping("/customers/{customerId}")
  public ResponseEntity<Customer> customer(@PathVariable String customerId) {
    return ResponseEntity.of(CUSTOMERS.stream().filter(c -> c.id().equals(customerId)).findFirst());
  }

  @GetMapping("/customers/{customerId}/orders")
  public Map<String, Object> orders(@PathVariable String customerId) {
    return page(ORDERS.stream().filter(o -> o.customerId().equals(customerId)).toList());
  }

  @GetMapping("/customers/{customerId}/orders/{orderId}")
  public ResponseEntity<Order> order(@PathVariable String customerId, @PathVariable String orderId) {
    return ResponseEntity.of(
        ORDERS.stream()
            .filter(o -> o.customerId().equals(customerId) && o.id().equals(orderId))
            .findFirst());
  }

  @GetMapping("/orders/{orderId}/lines")
  public Map<String, Object> lines(@PathVariable String orderId) {
    return page(LINES.stream().filter(l -> l.orderId().equals(orderId)).toList());
  }

  @GetMapping("/orders/{orderId}/lines/{lineId}")
  public ResponseEntity<Line> line(@PathVariable String orderId, @PathVariable String lineId) {
    return ResponseEntity.of(
        LINES.stream()
            .filter(l -> l.orderId().equals(orderId) && l.id().equals(lineId))
            .findFirst());
  }
}
