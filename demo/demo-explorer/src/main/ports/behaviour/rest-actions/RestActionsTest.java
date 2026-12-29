// Check the page response in the shared YAML layout.
import io.mateu.test.MateuTest;
import java.nio.file.Path;

public class RestActionsTest {
  public static void main(String[] args) {
    try (var app = MateuTest.builder().specs(Path.of("src/main/resources")).start()) {
      var page = app.open("/explorer/behaviour/rest-actions/notes");
      if (!page.component().toString().contains("saveNote")) throw new AssertionError(page.component());
    }
  }
}
