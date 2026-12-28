// Check the shared Page headers layout.
import io.mateu.test.MateuTest;
import java.nio.file.Path;

public class EmbeddedChromeTest {
  public static void main(String[] args) {
    try (var app = MateuTest.builder().specs(Path.of("src/main/ports/distributed/embedded-chrome")).start()) {
      var page = app.open("/page");
      if (!page.component().toString().contains("COMPACT")) throw new AssertionError(page.component());
    }
  }
}
