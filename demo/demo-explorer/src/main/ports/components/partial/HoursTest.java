// Check partial expansion in the shared YAML layout.
import io.mateu.test.MateuTest;
import java.nio.file.Path;

public class HoursTest {
  public static void main(String[] args) {
    try (var app = MateuTest.builder().specs(Path.of("src/main/resources")).start()) {
      var page = app.open("/explorer/components/partial/hours-page");
      if (!page.component().toString().contains("Thursday late opening")) throw new AssertionError(page.component());
    }
  }
}
