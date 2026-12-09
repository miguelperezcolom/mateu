package io.mateu.demo.drilldown;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;

/**
 * Navigating datasets in depth: customers → a customer → its orders → an order → its lines. The UI
 * is authored as data under {@code src/main/resources/specs/ui/}; this class only boots the server,
 * and {@link SalesApi} is the in-memory JSON API the pages read.
 */
@SpringBootApplication(scanBasePackages = "io.mateu.demo")
public class DrilldownApplication {

  public static void main(String[] args) {
    SpringApplication.run(DrilldownApplication.class, args);
  }
}
