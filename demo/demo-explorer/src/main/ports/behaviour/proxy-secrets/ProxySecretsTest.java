// Check the page response in the shared YAML layout.
import io.mateu.test.MateuTest;
import java.nio.file.Path;

public class ProxySecretsTest {
  public static void main(String[] args) {
    try (var app = MateuTest.builder().specs(Path.of("src/main/resources")).start()) {
      var page = app.open("/explorer/behaviour/proxy-secrets/vault");
      if (!page.component().toString().contains("Direct from the browser")) throw new AssertionError(page.component());
    }
  }
}
