// Check the shared Remote element layout.
import io.mateu.test.MateuTest;
import java.nio.file.Path;

public class RemoteElementImportsTest {
  public static void main(String[] args) {
    try (var app = MateuTest.builder().specs(Path.of("src/main/ports/distributed/remote-element-imports")).start()) {
      var page = app.open("/page");
      if (!page.component().toString().contains("/element")) throw new AssertionError(page.component());
    }
  }
}
