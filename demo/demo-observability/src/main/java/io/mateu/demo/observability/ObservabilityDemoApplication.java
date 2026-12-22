package io.mateu.demo.observability;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;

/**
 * Observability showcase. Run it with the OpenTelemetry Java agent against a local Grafana LGTM
 * stack ({@code observability/run.sh}) and every click is ONE trace: the browser's wait (the {@code
 * mateu.rum} span, from the RUM report), Mateu's span, the JDBC queries and the downstream HTTP call
 * to the inventory service. The client-error line of a failure carries the same trace id.
 */
@SpringBootApplication(scanBasePackages = "io.mateu.demo")
public class ObservabilityDemoApplication {

  public static void main(String[] args) {
    SpringApplication.run(ObservabilityDemoApplication.class, args);
  }
}
