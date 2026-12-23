package io.mateu.core.application.runaction;

import static org.assertj.core.api.Assertions.assertThat;

import io.mateu.core.testutil.SpecsDir;
import io.mateu.core.testutil.TestIdentities;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.annotations.Menu;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.interfaces.Actionable;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.MenuSupplier;
import java.nio.file.Path;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.concurrent.Callable;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.Future;
import java.util.concurrent.FutureTask;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.Function;
import java.util.function.Supplier;
import java.util.stream.Stream;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

/** To see which class each menu entry opens, no code of the application is run. */
class MenuScanRunsNothingTest {

  static final AtomicInteger RAN = new AtomicInteger();
  static boolean fails;

  static Page run() {
    RAN.incrementAndGet();
    if (fails) {
      throw new IllegalStateException("not now");
    }
    return new Page();
  }

  public static class Page {
    public String own = "x";
  }

  public static class Free {
    public String own = "FREEVAL";
  }

  /** A value that notices being asked for anything. */
  public static class Noticing extends Page {
    @Override
    public String toString() {
      run();
      return "noticing";
    }

    @Override
    public int hashCode() {
      run();
      return 1;
    }

    @Override
    public boolean equals(Object other) {
      run();
      return this == other;
    }
  }

  @UI("/shop")
  public static class Shop {
    @Menu public Free free;
    @Menu public Callable<Page> callable = () -> run();
    @Menu public Supplier<Page> supplier = () -> run();
    @Menu public Function<String, Page> function = x -> run();
    @Menu public Future<Page> future = new FutureTask<>(() -> run());
    @Menu public CompletableFuture<Page> completable = new CompletableFuture<>();
    @Menu public Mono<Page> mono = Mono.fromCallable(() -> run());
    @Menu public Flux<Page> flux = Flux.defer(() -> Flux.just(run()));
    @Menu public Optional<Page> optional = Optional.of(new Noticing());
    @Menu public Stream<Page> stream = Stream.of(1).map(x -> run());
    @Menu public Iterable<Page> iterable = () -> List.of(run()).iterator();
    @Menu public Object anyCallable = (Callable<Page>) () -> run();
    @Menu public Object anySupplier = (Supplier<Page>) () -> run();
    @Menu public Object anyMono = Mono.fromCallable(() -> run());
    @Menu public Object held = new Noticing();
    @Menu private Page behindGetter;

    public Page getBehindGetter() {
      return run();
    }
  }

  @UI("/broken")
  public static class Broken {
    @Menu public Object page = new Page();

    public Broken() {
      throw new IllegalStateException("no app today");
    }
  }

  @UI("/coded")
  public static class Coded implements MenuSupplier {
    @Override
    public List<Actionable> menu(HttpRequest httpRequest) {
      RAN.incrementAndGet();
      if ("fails".equals(how)) {
        throw new IllegalStateException("not now");
      }
      if ("slow".equals(how)) {
        try {
          Thread.sleep(300);
        } catch (InterruptedException e) {
          Thread.currentThread().interrupt();
        }
      }
      return List.of();
    }
  }

  @UI("/plain")
  public static class Plain {
    public String own = "PLAINVAL";
  }

  static String how;

  @TempDir Path dir;

  /** A menu built in code is asked in each request, unless it fails or is slow. */
  @ParameterizedTest
  @CsvSource({"well,true,3,4", "slow,true,1,2", "fails,true,1,2", "well,false,0,0"})
  void aMenuThatFailsOrIsSlowIsNotAskedInEveryRequest(
      String how, boolean restricts, int same, int another) {
    MenuScanRunsNothingTest.how = how;
    var layout = "layout: {type: FormField, id: own, dataType: string";
    SpecsDir.write(
        dir,
        Map.of("coded/entry.yaml", layout + (restricts ? ", eyesOnly: {roles: [boss]}}" : "}")));
    SpecsDir.over(
        dir,
        cl -> {
          try (var mateu = TestMateu.withUis(Coded.class, Plain.class)) {
            for (var i = 0; i < 3; i++) {
              assertThat(plain(mateu, "staff")).contains("PLAINVAL");
            }
            assertThat(RAN.get()).isEqualTo(same);
            assertThat(plain(mateu, "other")).contains("PLAINVAL");
            assertThat(RAN.get()).isEqualTo(another);
          }
          return null;
        });
  }

  private static String plain(TestMateu mateu, String role) {
    return String.valueOf(
        mateu.run(
            RunActionRqDto.builder()
                .route("/plain")
                .consumedRoute("/plain")
                .serverSideType(Plain.class.getName())
                .actionId("")
                .initiatorComponentId("x")
                .componentState(Map.of())
                .build(),
            TestIdentities.headersWithRoles(role)));
  }

  @BeforeEach
  void reset() {
    RAN.set(0);
  }

  @ParameterizedTest
  @ValueSource(booleans = {false, true})
  void lookingRunsNothing(boolean failing) {
    fails = failing;
    try (var mateu = TestMateu.withUis(Shop.class)) {
      var failed = new HashSet<String>();
      var known = MenuRoutes.all(Set.of(Shop.class, Broken.class), failed);
      MenuRoutes.inCode(Set.of(Shop.class, Broken.class), null, new HashSet<>());
      assertThat(RAN.get()).isZero();
      assertThat(known.get(Free.class.getName())).contains("shop/free", "free");
      assertThat(known.get(Noticing.class.getName())).contains("shop/held", "held");
      assertThat(failed).containsExactly("broken");
      assertThat(MenuRoutes.homesNotKnown(Set.of(Shop.class))).containsExactly("shop");
    } finally {
      fails = false;
    }
  }

  @ParameterizedTest
  @ValueSource(booleans = {false, true})
  void theOtherEntriesOpen(boolean failing) {
    fails = failing;
    try (var mateu = TestMateu.withUis(Shop.class)) {
      // the page inside the app, and the app with its menu
      for (var asked :
          List.of(
              List.of("/shop", Shop.class.getName(), "FREEVAL"), List.of("", "", "label=Free"))) {
        var answer =
            mateu.run(
                RunActionRqDto.builder()
                    .route("/shop/free")
                    .consumedRoute(asked.get(0))
                    .serverSideType(asked.get(1))
                    .actionId("")
                    .initiatorComponentId("x")
                    .componentState(Map.of())
                    .build());
        assertThat(String.valueOf(answer)).contains(asked.get(2));
      }
      assertThat(RAN.get()).isZero();
    } finally {
      fails = false;
    }
  }
}
