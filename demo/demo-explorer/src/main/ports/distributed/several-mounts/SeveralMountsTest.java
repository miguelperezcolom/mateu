// Check the shared Welcome screens layout.
import io.mateu.test.MateuTest;
import java.nio.file.Path;

public class SeveralMountsTest {
  public static void main(String[] args) {
    try (var app = MateuTest.builder().specs(Path.of("src/main/ports/distributed/several-mounts")).start()) {
      var page = app.open("/page");
      if (!page.component().toString().contains("/yaml-mount")) throw new AssertionError(page.component());
    }
  }
}
