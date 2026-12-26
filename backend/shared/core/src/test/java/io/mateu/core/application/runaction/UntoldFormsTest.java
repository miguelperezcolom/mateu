package io.mateu.core.application.runaction;

import static org.assertj.core.api.Assertions.assertThat;

import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import io.mateu.core.infra.declarative.orchestrators.crud.AutoCrud;
import io.mateu.core.infra.declarative.orchestrators.crud.Crud;
import io.mateu.uidl.annotations.EyesOnly;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.Access;
import io.mateu.uidl.data.RouteEntry;
import io.mateu.uidl.data.RouteTable;
import io.mateu.uidl.interfaces.Identifiable;
import java.net.URL;
import java.net.URLClassLoader;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.stream.Collectors;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.slf4j.LoggerFactory;

/** A developer is told that the role of a list does not reach the forms it says nothing of. */
class UntoldFormsTest {

  public abstract static class Untold
      extends Crud<Object, Object, Object, Object, Object, String> {}

  @UI("/closed")
  @EyesOnly(roles = "finance")
  public abstract static class Closed extends Untold {}

  @UI("/keyed")
  public abstract static class Keyed extends Untold {}

  @UI("/for-all")
  public abstract static class ForAll extends Untold {}

  public abstract static class Held extends Untold {}

  @UI("/holder")
  @EyesOnly(roles = "finance")
  public static class Holder {
    public Held lines;
  }

  public abstract static class Said implements Identifiable {}

  @UI("/said")
  @EyesOnly(roles = "finance")
  public abstract static class SaidCrud extends AutoCrud<Said> {}

  public static class Form {}

  @EyesOnly(roles = "finance")
  public static class ShutForm {}

  @TempDir Path dir;

  private static final List<Class<?>> PAGES =
      List.of(Closed.class, Keyed.class, ForAll.class, Holder.class, SaidCrud.class);

  private static List<String> heard(Runnable work) {
    var log = (Logger) LoggerFactory.getLogger(UntoldForms.class);
    var heard = new ListAppender<ILoggingEvent>();
    heard.start();
    log.addAppender(heard);
    try {
      work.run();
    } finally {
      log.detachAppender(heard);
    }
    return heard.list.stream().map(ILoggingEvent::getFormattedMessage).toList();
  }

  @Test
  void theListsClosedByARoleThatSayNothingOfTheirForms() {
    var keyed =
        new RouteTable(
            List.of(
                RouteEntry.builder()
                    .route("keyed")
                    .access(Access.builder().roles(List.of("finance")).build())
                    .build(),
                RouteEntry.builder().route("for-all").build()));
    assertThat(UntoldForms.in(PAGES, keyed))
        .containsExactly(Closed.class.getName(), Held.class.getName(), Keyed.class.getName());
    assertThat(UntoldForms.in(PAGES, new RouteTable(List.of())))
        .containsExactly(Closed.class.getName(), Held.class.getName());
  }

  @Test
  void eachIsToldOnceWhenTheRoutesAreRead() throws Exception {
    var index = dir.resolve("META-INF/mateu/ui-registrations");
    Files.createDirectories(index.getParent());
    Files.writeString(
        index,
        PAGES.stream()
            .map(
                page ->
                    "class=" + page.getName() + "\npath=" + page.getAnnotation(UI.class).value())
            .collect(Collectors.joining("\n---\n")));
    try (var loader =
        new URLClassLoader(new URL[] {dir.toUri().toURL()}, getClass().getClassLoader())) {
      var heard =
          heard(
              () -> {
                new RouteRegistry().load(loader);
                new RouteRegistry().load(loader);
              });
      assertThat(heard).hasSize(2);
      assertThat(heard)
          .allMatch(line -> line.contains("Put the role on the form's class"))
          .anyMatch(line -> line.startsWith(Closed.class.getName() + " is closed by a role"))
          .anyMatch(line -> line.startsWith(Held.class.getName() + " is closed by a role"));
    }
  }

  @Test
  void aFormThatLoadsWithNoRoleOfItsOwnIsToldMoreStrongly() {
    var heard =
        heard(
            () -> {
              UntoldForms.loads(Closed.class, Form.class);
              UntoldForms.loads(Closed.class, Form.class);
              UntoldForms.loads(Closed.class, ShutForm.class);
              UntoldForms.loads(ForAll.class, Form.class);
              UntoldForms.loads(SaidCrud.class, Said.class);
            });
    assertThat(heard).hasSize(1);
    assertThat(heard.get(0))
        .startsWith("ANYBODY WHO CAN CALL THE APPLICATION CAN ASK FOR WHAT " + Form.class.getName())
        .contains(Closed.class.getName())
        .endsWith("Put the role on Form.");
  }
}
