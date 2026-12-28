// Check the template emitted for the shared YAML layout.
import io.mateu.test.MateuTest;
import java.nio.file.Path;
import java.util.Map;

public class DashboardLandingPageTest {
  public static void main(String[] args) {
    try (var app = MateuTest.builder().specs(Path.of("src/main/resources/specs/ui")).start()) {
      var page = app.open("/explorer/page-templates/dashboard-landing-page/dashboard");
      var metadata = (Map<?, ?>) page.component().get("metadata");
      var template = (Map<?, ?>) metadata.get("template");
      if (!"DashboardLandingPage".equals(template.get("type"))) throw new AssertionError(template);
    }
  }
}
