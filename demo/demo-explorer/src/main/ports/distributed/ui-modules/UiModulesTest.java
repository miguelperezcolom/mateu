// Check the shared Helpdesk module layout.
import io.mateu.test.MateuTest;
import java.nio.file.Path;

public class UiModulesTest {
  public static void main(String[] args) {
    try (var app = MateuTest.builder().specs(Path.of("src/main/ports/distributed/ui-modules")).start()) {
      var page = app.open("/page");
      if (!page.component().toString().contains("/helpdesk")) throw new AssertionError(page.component());
    }
  }
}
