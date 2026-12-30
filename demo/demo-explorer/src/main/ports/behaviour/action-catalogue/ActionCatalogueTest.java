// Check the page response in the shared YAML layout.
import io.mateu.test.MateuTest;
import java.nio.file.Path;

public class ActionCatalogueTest {
  public static void main(String[] args) {
    try (var app = MateuTest.builder().specs(Path.of("src/main/resources")).start()) {
      var page = app.open("/explorer/behaviour/action-catalogue/page");
      if (!page.component().toString().contains("behaviourPing")) throw new AssertionError(page.component());
    }
  }
}
