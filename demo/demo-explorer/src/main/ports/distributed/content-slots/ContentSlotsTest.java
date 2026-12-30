// Check the shared Content slots layout.
import io.mateu.test.MateuTest;
import java.nio.file.Path;

public class ContentSlotsTest {
  public static void main(String[] args) {
    try (var app = MateuTest.builder().specs(Path.of("src/main/ports/distributed/content-slots")).start()) {
      var page = app.open("/page");
      if (!page.component().toString().contains("No news today")) throw new AssertionError(page.component());
    }
  }
}
