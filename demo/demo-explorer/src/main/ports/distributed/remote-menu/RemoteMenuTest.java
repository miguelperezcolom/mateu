// Check the shared Federated console layout.
import io.mateu.test.MateuTest;
import java.nio.file.Path;

public class RemoteMenuTest {
  public static void main(String[] args) {
    try (var app = MateuTest.builder().specs(Path.of("src/main/ports/distributed/remote-menu")).start()) {
      var page = app.exchange(io.mateu.dtos.RunActionRqDto.builder().route("").build(), io.mateu.test.Identity.anonymous());
      if (!page.toString().contains("/inventory")) throw new AssertionError(page);
    }
  }
}
