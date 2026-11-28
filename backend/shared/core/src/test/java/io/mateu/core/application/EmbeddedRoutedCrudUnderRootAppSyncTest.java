package io.mateu.core.application;

import static io.mateu.core.application.EmbeddedRoutedCrudInTabSyncTest.assertListsTheHotelsRooms;
import static io.mateu.core.application.EmbeddedRoutedCrudInTabSyncTest.onlyIsland;
import static org.assertj.core.api.Assertions.assertThat;

import io.mateu.core.application.EmbeddedRoutedCrudInTabSyncTest.CallableContractPage;
import io.mateu.core.application.EmbeddedRoutedCrudInTabSyncTest.RoomTypes;
import io.mateu.core.application.EmbeddedRoutedCrudInTabSyncTest.Routes;
import io.mateu.core.application.EmbeddedRoutedCrudInTabSyncTest.SubresourceContractPage;
import io.mateu.core.testutil.TestMateu;
import io.mateu.uidl.annotations.App;
import io.mateu.uidl.annotations.Menu;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.annotations.UI;
import java.util.List;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

/**
 * The same pages under a ROOT app whose menu also opens the embedded crud (the backoffice's shape):
 * a root app changes how every route resolves, so it gets a harness of its own.
 */
class EmbeddedRoutedCrudUnderRootAppSyncTest {

  @UI("")
  @Title("Backoffice")
  @App
  public static class Home {
    @Menu public Catalogue catalogue;

    public static class Catalogue {
      @Menu public RoomTypes roomTypes;
    }
  }

  static TestMateu mateu;

  @BeforeAll
  static void boot() {
    mateu = TestMateu.withUisAndBeans(List.of(new Routes()), Home.class, RoomTypes.class);
  }

  @AfterAll
  static void shutdown() {
    mateu.close();
  }

  @Test
  void theCallableTabListsTheHotelsRooms() {
    var island = onlyIsland(contentOf("/_ert/contracts/5", CallableContractPage.class));
    assertListsTheHotelsRooms(mateu, island);
  }

  @Test
  void theSubresourceTabListsTheHotelsRooms() {
    var island = onlyIsland(contentOf("/_ert/sub-contracts/5", SubresourceContractPage.class));
    assertListsTheHotelsRooms(mateu, island);
  }

  /** The page's content load (under a shell, the screen is the SECOND load). */
  private static io.mateu.dtos.UIIncrementDto contentOf(String route, Class<?> page) {
    var answer =
        mateu.run(
            io.mateu.dtos.RunActionRqDto.builder()
                .route(route)
                .consumedRoute("")
                .serverSideType(page.getName())
                .actionId("")
                .initiatorComponentId("content")
                .componentState(java.util.Map.of())
                .parameters(java.util.Map.of())
                .build());
    assertThat(String.valueOf(answer)).contains("Rooms");
    return answer;
  }
}
