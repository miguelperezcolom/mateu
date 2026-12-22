package io.mateu.demo.observability;

import java.util.Map;
import java.util.concurrent.ThreadLocalRandom;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Stands in for a downstream service (in a real system another deployment — or an EventConductor
 * process). It lives in the same app to keep the demo one command, but it is called over HTTP, so
 * the trace shows a real client span, a server span and the query beneath it.
 */
@RestController
@RequestMapping("/inventory")
class InventoryService {

  private final JdbcTemplate jdbc;

  InventoryService(JdbcTemplate jdbc) {
    this.jdbc = jdbc;
  }

  @GetMapping("/stock/{sku}")
  Map<String, Object> stock(@PathVariable String sku) throws InterruptedException {
    // a little real-world latency
    Thread.sleep(ThreadLocalRandom.current().nextInt(60, 220));
    var units =
        jdbc.query(
            "select units from stock where sku = ?", rs -> rs.next() ? rs.getInt(1) : 0, sku);
    return Map.of("sku", sku, "units", units == null ? 0 : units);
  }

  @PostMapping("/reserve/{sku}/{quantity}")
  ResponseEntity<Void> reserve(@PathVariable String sku, @PathVariable int quantity)
      throws InterruptedException {
    Thread.sleep(ThreadLocalRandom.current().nextInt(40, 120));
    int changed =
        jdbc.update(
            "update stock set units = units - ? where sku = ? and units >= ?",
            quantity,
            sku,
            quantity);
    return changed == 1 ? ResponseEntity.noContent().build() : ResponseEntity.status(409).build();
  }
}
