package io.mateu.apptemplates.adminpanel;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;

/**
 * App template #1 — the admin panel. Runs on invented sample data (an in-memory backend, also
 * served at {@code /api}) unless {@code app.backend.url} names a backend implementing {@code
 * app-template.yaml}. See README.md and design/app-templates.md.
 */
@SpringBootApplication(scanBasePackages = "io.mateu.apptemplates")
public class AdminPanelApplication {

  public static void main(String[] args) {
    SpringApplication.run(AdminPanelApplication.class, args);
  }
}
