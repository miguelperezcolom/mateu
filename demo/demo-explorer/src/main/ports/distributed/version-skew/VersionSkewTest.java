// Check the shared Stock monitor layout.
import io.mateu.test.MateuTest;
import java.nio.file.Path;

public class VersionSkewTest {
  public static void main(String[] args) {
    try (var app = MateuTest.builder().specs(Path.of("src/main/ports/distributed/version-skew")).start()) {
      var page = app.open("/page");
      if (!page.component().toString().contains("/stock")) throw new AssertionError(page.component());
    }
  }
}
