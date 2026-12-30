// Check the title of the shared gallery page.
import io.mateu.test.MateuTest;
import java.nio.file.Path;

public class GalleryTest {
  public static void main(String[] args) {
    try (var app = MateuTest.builder().specs(Path.of("../../conformance/matrix")).start()) {
      var page = app.open("/gallery/overview");
      if (!page.component().toString().contains("Overview")) throw new AssertionError(page.component());
    }
  }
}
