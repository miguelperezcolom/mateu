// Check the shared Help Center layout.
import io.mateu.test.MateuTest;
import java.nio.file.Path;

public class StaticBundleTest {
  public static void main(String[] args) {
    try (var app = MateuTest.builder().specs(Path.of("remotes/static-remote/src/main/resources")).start()) {
      var page = app.open("/faq");
      if (!page.component().toString().contains("Frequently asked questions")) throw new AssertionError(page.component());
    }
  }
}
