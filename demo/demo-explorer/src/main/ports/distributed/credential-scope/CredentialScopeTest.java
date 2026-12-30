// Check the shared Public echo layout.
import io.mateu.test.MateuTest;
import java.nio.file.Path;

public class CredentialScopeTest {
  public static void main(String[] args) {
    try (var app = MateuTest.builder().specs(Path.of("src/main/ports/distributed/credential-scope")).start()) {
      var page = app.open("/page");
      if (!page.component().toString().contains("/id-none")) throw new AssertionError(page.component());
    }
  }
}
