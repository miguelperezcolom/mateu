// Check the shared Identity echo layout.
import io.mateu.test.MateuTest;
import java.nio.file.Path;

public class IdentityAcrossRemotesTest {
  public static void main(String[] args) {
    try (var app = MateuTest.builder().specs(Path.of("src/main/ports/distributed/identity-across-remotes")).start()) {
      var page = app.open("/page");
      if (!page.component().toString().contains("/id-none")) throw new AssertionError(page.component());
    }
  }
}
