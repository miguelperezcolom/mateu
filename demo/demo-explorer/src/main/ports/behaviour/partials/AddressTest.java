// Check partial expansion in the shared YAML layout.
import io.mateu.test.MateuTest;
import java.nio.file.Path;

public class AddressTest {
  public static void main(String[] args) {
    try (var app = MateuTest.builder().specs(Path.of("src/main/resources")).start()) {
      var page = app.open("/explorer/behaviour/partials/order");
      if (!page.component().toString().contains("Postcode")) throw new AssertionError(page.component());
    }
  }
}
