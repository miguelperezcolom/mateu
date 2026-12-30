// Check the shared Cache policies layout.
import io.mateu.test.MateuTest;
import java.nio.file.Path;

public class FragmentCacheTest {
  public static void main(String[] args) {
    try (var app = MateuTest.builder().specs(Path.of("src/main/ports/distributed/fragment-cache")).start()) {
      var page = app.open("/page");
      if (!page.component().toString().contains("/mf-cached-shared")) throw new AssertionError(page.component());
    }
  }
}
