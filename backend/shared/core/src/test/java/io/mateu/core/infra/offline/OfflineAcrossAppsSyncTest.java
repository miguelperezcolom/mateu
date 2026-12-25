package io.mateu.core.infra.offline;

import static org.assertj.core.api.Assertions.assertThat;

import io.mateu.core.infra.WireMapper;
import io.mateu.core.infra.declarative.orchestrators.crud.AutoCrud;
import io.mateu.core.testutil.SpecsDir;
import io.mateu.core.testutil.TestIdentities;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.annotations.App;
import io.mateu.uidl.annotations.Menu;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.interfaces.CrudStore;
import io.mateu.uidl.offline.Offline;
import io.mateu.uidl.offline.OfflineDataset;
import io.mateu.uidl.offline.SyncDirection;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

/** The lists of a dataset are those of the whole application, whichever app a device asks. */
class OfflineAcrossAppsSyncTest {

  @Offline(dataset = "shared-visits")
  public static class FrontVisits extends AutoCrud<OfflineInnerObjectsSyncTest.Visit> {
    @Override
    public CrudStore<OfflineInnerObjectsSyncTest.Visit> store() {
      return OfflineInnerObjectsSyncTest.STORE;
    }
  }

  @Offline(dataset = "shared-visits")
  public static class BackVisits extends FrontVisits {}

  @UI("/front")
  @App
  public static class Front {
    @Menu FrontVisits visits;
  }

  @UI("/back")
  @App
  public static class Back {
    @Menu BackVisits visits;
  }

  /** Shows none of the lists. */
  @UI("/other")
  @App
  public static class Other {
    @Menu String home = "/";
  }

  @OfflineDataset(name = "shared-visits", direction = SyncDirection.BOTH)
  public static class SharedSync extends CrudStoreSyncSource<OfflineInnerObjectsSyncTest.Visit> {
    public SharedSync() {
      super(OfflineInnerObjectsSyncTest.Visit.class, OfflineInnerObjectsSyncTest.STORE);
    }
  }

  @BeforeEach
  @AfterEach
  void fresh() {
    OfflineInnerObjectsSyncTest.held = new OfflineInnerObjectsSyncTest.Visit();
    OfflineManifests.reset();
  }

  @ParameterizedTest
  @CsvSource({"front, true", "back, true", "front back, false"})
  void theAppThatIsAskedDecidesNothing(String closed, boolean opens, @TempDir Path specs) {
    var routes = new StringBuilder("type: Routes\nroutes:\n");
    for (var app : closed.split(" ")) {
      routes.append("  - {route: '" + app + "/visits/:id', access: {roles: [boss]}}\n");
    }
    SpecsDir.write(specs, Map.of("routes.yaml", routes.toString()));
    SpecsDir.over(
        specs,
        cl -> {
          try (var mateu =
              TestMateu.withUisAndBeans(
                  List.of(new SharedSync()), Front.class, Back.class, Other.class)) {
            for (var app : List.of(Front.class, Back.class, Other.class)) {
              var pulled =
                  ask(mateu, app, OfflineActions.PULL, Map.of("dataset", "shared-visits"), "staff");
              assertThat(pulled.contains("Palma")).as("sent, asked to %s", app).isEqualTo(opens);

              var change =
                  Map.of(
                      "key",
                      "1",
                      "op",
                      "update",
                      "record",
                      Map.of("id", "1", "title", "new"),
                      "changedFields",
                      Map.of("title", "new"),
                      "changeId",
                      "across-" + closed + app.getSimpleName());
              var pushed =
                  ask(
                      mateu,
                      app,
                      OfflineActions.PUSH,
                      Map.of("dataset", "shared-visits", "change", change),
                      "staff");
              assertThat(pushed)
                  .as("changed, asked to %s", app)
                  .contains(opens ? "\"accepted\"" : "\"rejected\"");
            }
          }
          return null;
        });
  }

  private static String ask(
      TestMateu mateu, Class<?> app, String action, Map<String, Object> parameters, String role) {
    var answer =
        mateu.run(
            RunActionRqDto.builder()
                .route("")
                .consumedRoute("")
                .serverSideType(app.getName())
                .actionId(action)
                .initiatorComponentId("app")
                .componentState(Map.of())
                .parameters(parameters)
                .build(),
            TestIdentities.headersWithRoles(role));
    return WireMapper.shared().valueToTree(answer).toString();
  }
}
