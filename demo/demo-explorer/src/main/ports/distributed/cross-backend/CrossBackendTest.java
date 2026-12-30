// Check the shared Sales reports layout.
import io.mateu.test.MateuTest;
import java.nio.file.Path;

public class CrossBackendTest {
  public static void main(String[] args) {
    try (var app = MateuTest.builder().specs(Path.of("src/main/ports/distributed/cross-backend")).start()) {
      var page = app.open("/page");
      if (!page.component().toString().contains("/reports/sales")) throw new AssertionError(page.component());
    }
  }
}
