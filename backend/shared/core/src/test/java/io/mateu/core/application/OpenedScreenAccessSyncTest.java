package io.mateu.core.application;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.SerializationFeature;
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule;
import io.mateu.core.application.security.MateuForbiddenException;
import io.mateu.core.testutil.SpecsDir;
import io.mateu.core.testutil.TestIdentities;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.annotations.Button;
import io.mateu.uidl.annotations.Menu;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.Message;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/** Who may open a screen is judged on the screen that opens, wherever the request says it is. */
class OpenedScreenAccessSyncTest {

  static final AtomicInteger RAN = new AtomicInteger();

  public static class Pay {
    public String own = "HUSH-pay";

    @Button
    public Message act() {
      RAN.incrementAndGet();
      return new Message("HUSH-acted");
    }
  }

  public static class Free {
    public String own = "FREEVAL";
  }

  public static class Group {
    @Menu public Pay deep;
  }

  @UI("/shop")
  public static class Shop {
    @Menu public Free free;
    @Menu public Pay pay;
    @Menu public Group group;

    @Menu
    public java.util.concurrent.Callable<Pay> made =
        () -> {
          RAN.incrementAndGet();
          return new Pay();
        };
  }

  @UI("")
  public static class Root {
    @Menu public Free free;
    @Menu public Pay pay;
    @Menu public Group group;

    @Menu
    public java.util.concurrent.Callable<Pay> made =
        () -> {
          RAN.incrementAndGet();
          return new Pay();
        };
  }

  @UI("/alone")
  public static class Alone {
    public String own = "HUSH-alone";
  }

  @TempDir Path dir;

  private String ask(
      Class<?> app,
      String table,
      String role,
      String type,
      String route,
      String at,
      String action) {
    SpecsDir.write(dir, Map.of("routes.yaml", table));
    return SpecsDir.over(
        dir,
        cl -> {
          try (var mateu = TestMateu.withUis(app)) {
            return new ObjectMapper()
                .registerModule(new JavaTimeModule())
                .disable(SerializationFeature.FAIL_ON_EMPTY_BEANS)
                .valueToTree(
                    mateu.run(
                        RunActionRqDto.builder()
                            .route(route)
                            .consumedRoute(at)
                            .serverSideType(type)
                            .actionId(action)
                            .initiatorComponentId("x")
                            .componentState(Map.of())
                            .build(),
                        TestIdentities.headersWithRoles(role)))
                .toString();
          } catch (MateuForbiddenException e) {
            return "403";
          }
        });
  }

  private static String table(String base, String... closed) {
    var out = new StringBuilder("type: Routes\nbasePath: \"" + base + "\"\nroutes:\n");
    for (var route : closed) {
      out.append("  - {route: ").append(route).append(", access: {roles: [boss]}}\n");
    }
    return out.toString();
  }

  @Test
  void anEntryOfTheMenuIsJudgedAtItsOwnPath() {
    var open = new ArrayList<String>();
    var shown = 0;
    for (var app : List.of(Shop.class, Root.class)) {
      var base = app == Shop.class ? "/shop" : "";
      for (var bound : new String[] {"", "    viewModel: " + Pay.class.getName() + "\n"}) {
        var table =
            table(base, "pay", "made", "group/deep")
                + (bound.isEmpty()
                    ? ""
                    : "  - route: other\n    access: {roles: [boss]}\n" + bound);
        for (var entry : new String[] {"/pay", "/made", "/group/deep"}) {
          for (var at : new String[] {"", "_empty", base, "/x", base + "x", "/free", "/f", "x"}) {
            for (var glue : new String[] {"", "/y"}) {
              for (var type : new String[] {"", app.getName()}) {
                for (var action : new String[] {"", "act"}) {
                  var route = ("_empty".equals(at) ? "" : at) + entry + glue;
                  var ran = RAN.get();
                  if (ask(app, table, "staff", type, route, at, action).contains("HUSH")
                      || RAN.get() != ran) {
                    open.add(app.getSimpleName() + " " + route + " at " + at + " " + action);
                  }
                  shown +=
                      ask(app, table, "boss", type, route, at, action).contains("HUSH") ? 1 : 0;
                }
              }
            }
          }
        }
      }
    }
    assertThat(open).isEmpty();
    assertThat(shown).isGreaterThan(50);
  }

  @UI("/shop")
  public static class Failing {
    @Menu public Free free;

    @Menu
    public java.util.concurrent.Callable<Pay> made =
        () -> {
          throw new IllegalStateException("not now");
        };
  }

  @Test
  void anEntryThatFailsDoesNotTakeTheOthersWithIt() {
    assertThat(
            ask(
                Failing.class,
                table("/shop", "pay"),
                "staff",
                Failing.class.getName(),
                "/shop/free",
                "/shop",
                ""))
        .contains("FREEVAL");
  }

  @Test
  void whatIsNotClosedStillOpens() {
    for (var app : List.of(Shop.class, Root.class)) {
      var base = app == Shop.class ? "/shop" : "";
      assertThat(ask(app, table(base, "pay"), "staff", app.getName(), base + "/free", base, ""))
          .contains("FREEVAL");
    }
  }

  @Test
  void aViewIsJudgedByItsOwnRouteWhereverItIsAskedFor() {
    for (var route : new String[] {"/alone", "/elsewhere", ""}) {
      assertThat(
              ask(Alone.class, table("", "alone"), "staff", Alone.class.getName(), route, "", ""))
          .as(route)
          .isEqualTo("403");
    }
    assertThat(
            ask(Alone.class, table("", "alone"), "boss", Alone.class.getName(), "/alone", "", ""))
        .contains("HUSH-alone");
  }

  @Test
  void whatItsLayoutHidesIsHiddenToo() {
    SpecsDir.write(
        dir,
        Map.of(
            "pay.yaml",
            "layout: {type: FormField, id: own, dataType: string, eyesOnly: {roles: [boss]}}\n"));
    var table =
        "type: Routes\nroutes:\n  - {route: q, viewModel: "
            + Pay.class.getName()
            + ", layout: pay.yaml}\n";
    for (var at : new String[] {"", "/x"}) {
      assertThat(ask(Root.class, table, "staff", Root.class.getName(), at + "/pay", at, ""))
          .as(at)
          .doesNotContain("HUSH");
      assertThat(ask(Root.class, table, "boss", Root.class.getName(), at + "/pay", at, ""))
          .as(at)
          .contains("HUSH");
    }
  }
}
