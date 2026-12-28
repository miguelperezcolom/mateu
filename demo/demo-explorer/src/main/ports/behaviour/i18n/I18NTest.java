// Check the page response in the shared YAML layout.
import io.mateu.test.MateuTest;
import java.nio.file.Path;

public class I18NTest {
  public static void main(String[] args) {
    try (var app = MateuTest.builder().specs(Path.of("src/main/resources")).start()) {
      var page = app.open("/explorer/behaviour/i18n/page");
      if (!page.component().toString().contains("A page written in YAML")) throw new AssertionError(page.component());
    }
  }
}
