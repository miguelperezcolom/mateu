// Check the shared Client resolution layout.
import io.mateu.test.MateuTest;
import java.nio.file.Path;

public class ClientVsServerTest {
  public static void main(String[] args) {
    try (var app = MateuTest.builder().specs(Path.of("src/main/ports/distributed/client-vs-server")).start()) {
      var page = app.open("/page");
      if (!page.component().toString().contains("/mf-fast")) throw new AssertionError(page.component());
    }
  }
}
