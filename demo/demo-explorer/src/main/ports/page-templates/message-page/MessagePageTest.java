// Check the template emitted for the shared YAML layout.
import io.mateu.test.MateuTest;
import java.nio.file.Path;
import java.util.Map;

public class MessagePageTest {
  public static void main(String[] args) {
    try (var app = MateuTest.builder().specs(Path.of("src/main/resources/specs/ui")).start()) {
      var page = app.open("/explorer/page-templates/message-page/message");
      var metadata = (Map<?, ?>) page.component().get("metadata");
      var template = (Map<?, ?>) metadata.get("template");
      if (!"MessagePage".equals(template.get("type"))) throw new AssertionError(template);
    }
  }
}
