package io.mateu.apptemplates.opsconsole;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;

/**
 * App template #2 — the operations console. Runs on invented sample data (an in-memory backend,
 * also served at {@code /api}) unless {@code app.backend.url} names a backend implementing {@code
 * app-template.yaml}. See README.md and design/app-templates.md.
 */
@SpringBootApplication(scanBasePackages = "io.mateu.apptemplates")
public class OpsConsoleApplication {

  public static void main(String[] args) {
    SpringApplication.run(OpsConsoleApplication.class, args);
  }
}
