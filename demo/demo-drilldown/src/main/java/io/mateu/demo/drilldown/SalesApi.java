package io.mateu.demo.drilldown;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.stream.IntStream;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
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

  /**
   * Three named customers, then enough others for the customers page to scroll: Back from a customer
   * finds the list where it was left, with the opened row focused (navigation in depth §5).
   */
  static final List<Customer> CUSTOMERS = seedCustomers();

  /**
   * ACME has a dozen orders and its listing shows five per page, so the automatic previous / next of
   * an order (navigation in depth §6) has a page edge to cross: next on the fifth order asks the
   * listing's own search for the second page.
   */
  static final List<Order> ORDERS = seedOrders();

  private static List<Customer> seedCustomers() {
    var all = new ArrayList<Customer>();
    all.add(new Customer("acme", "ACME Corp", "Springfield", "Enterprise"));
    all.add(new Customer("globex", "Globex", "Cypress Creek", "Enterprise"));
    all.add(new Customer("initech", "Initech", "Austin", "Mid-market"));
    String[] cities = {"Lisbon", "Valencia", "Lyon", "Porto", "Turin", "Ghent", "Bilbao", "Graz"};
    IntStream.rangeClosed(1, 37)
        .forEach(
            i ->
                all.add(
                    new Customer(
                        "customer-" + i,
                        "Customer " + i,
                        cities[i % cities.length],
                        i % 3 == 0 ? "Enterprise" : "Small business")));
    return List.copyOf(all);
  }

  private static List<Order> seedOrders() {
    var all = new ArrayList<Order>();
    String[] statuses = {"Shipped", "Open", "Open", "Cancelled"};
    IntStream.rangeClosed(1, 12)
        .forEach(
            i ->
                all.add(
                    new Order(
                        String.valueOf(1000 + i),
                        "acme",
                        "2026-11-%02d".formatted(i * 2),
                        statuses[i % statuses.length],
                        new BigDecimal(100 * i + ".50"))));
    all.add(new Order("2001", "globex", "2026-10-28", "Shipped", new BigDecimal("5600.00")));
    all.add(new Order("2002", "globex", "2026-11-30", "Open", new BigDecimal("720.00")));
    all.add(new Order("3001", "initech", "2026-11-11", "Cancelled", new BigDecimal("45.00")));
    return List.copyOf(all);
  }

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

  /** One page of {@code all}: the endpoint pages, the listing says which page through its url. */
  private static <T> Map<String, Object> page(List<T> all, int page, int size) {
    int from = Math.min(Math.max(page, 0) * Math.max(size, 1), all.size());
    int to = Math.min(from + Math.max(size, 1), all.size());
    return Map.of("content", all.subList(from, to), "totalElements", all.size());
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
  public Map<String, Object> orders(
      @PathVariable String customerId,
      @RequestParam(defaultValue = "0") int page,
      @RequestParam(defaultValue = "5") int size) {
    return page(
        ORDERS.stream().filter(o -> o.customerId().equals(customerId)).toList(), page, size);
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
