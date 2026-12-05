package io.mateu.core.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import io.mateu.core.application.security.MateuForbiddenException;
import io.mateu.core.infra.savedviews.SavedViews;
import io.mateu.core.testutil.TestIdentities;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.AppDto;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.dtos.UIIncrementDto;
import io.mateu.uidl.annotations.App;
import io.mateu.uidl.annotations.Menu;
import io.mateu.uidl.annotations.UI;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

/**
 * Saved listing views kept on the server: a signed-in caller's views follow them (the {@code
 * _saved-views-*} app-level actions), are theirs only, and every request is checked by the server —
 * names, values, bounds. An anonymous caller (or an app keeping them in the browser) is refused.
 */
class SavedViewsSyncTest {

  @SuppressWarnings("unused")
  @UI("/sv-app")
  @App
  public static class SvApp {
    @Menu String home = "/";
  }

  static TestMateu mateu;
  static int caller;

  @BeforeAll
  static void boot() {
    mateu = TestMateu.withUis(SvApp.class);
  }

  @AfterAll
  static void shutdown() {
    mateu.close();
  }

  @AfterEach
  void storageBack() {
    System.clearProperty(SavedViews.STORAGE_PROPERTY);
  }

  /** A fresh signed-in caller per test (the default store is process-wide). */
  private static Map<String, String> someone() {
    return TestIdentities.headersFor("sv-user-" + (++caller), "user");
  }

  private static UIIncrementDto run(
      String action, Map<String, Object> parameters, Map<String, String> headers) {
    return mateu.run(
        RunActionRqDto.builder()
            .route("/sv-app")
            .consumedRoute("/sv-app")
            .serverSideType(SvApp.class.getName())
            .actionId(action)
            .initiatorComponentId("_ux")
            .componentState(Map.of())
            .parameters(parameters)
            .build(),
        headers);
  }

  @SuppressWarnings("unchecked")
  private static List<Map<String, Object>> views(UIIncrementDto increment) {
    var data = (Map<String, Object>) increment.fragments().get(0).data();
    return (List<Map<String, Object>>) data.get("_savedViews");
  }

  private static String message(UIIncrementDto increment) {
    return increment.messages().isEmpty() ? "" : increment.messages().get(0).text();
  }

  private static Map<String, Object> save(String scope, String name, Map<String, Object> values) {
    var p = new HashMap<String, Object>();
    p.put("scope", scope);
    p.put("name", name);
    p.put("values", values);
    return p;
  }

  private static AppDto app(Map<String, String> headers) {
    return FullSyncPipelineTest.findMetadata(
        mateu
            .run(RunActionRqDto.builder().route("/sv-app").actionId("").build(), headers)
            .fragments()
            .get(0)
            .component(),
        AppDto.class);
  }

  @Test
  void theAppTellsASignedInCallerTheirViewsLiveOnTheServer() {
    assertThat(app(someone()).savedViewsOnServer()).isTrue();
    assertThat(app(Map.of()).savedViewsOnServer()).as("anonymous: kept in the browser").isFalse();
    System.setProperty(SavedViews.STORAGE_PROPERTY, "browser");
    assertThat(app(someone()).savedViewsOnServer())
        .as("the app keeps them in the browser")
        .isFalse();
  }

  @Test
  void saveListDeleteAndTheDefaultView() {
    var me = someone();
    assertThat(views(run("_saved-views-list", Map.of("scope", "/orders"), me))).isEmpty();
    var values = new LinkedHashMap<String, Object>();
    values.put("searchText", "acme");
    values.put("status", List.of("OPEN", "HELD"));
    values.put("total_from", 100);
    values.put("empty", "");
    var saved = views(run("_saved-views-save", save("/orders", "  Open ACME  ", values), me));
    assertThat(saved).hasSize(1);
    assertThat(saved.get(0))
        .containsEntry("name", "Open ACME")
        .containsEntry("isDefault", false)
        .containsEntry(
            "values",
            Map.of("searchText", "acme", "status", List.of("OPEN", "HELD"), "total_from", 100));
    views(run("_saved-views-save", save("/orders", "Mine", Map.of("owner", "me")), me));

    // the default: one per listing; asking again for another moves it; no name clears it
    var withDefault =
        views(run("_saved-views-default", Map.of("scope", "/orders", "name", "Mine"), me));
    assertThat(withDefault).extracting(v -> v.get("isDefault")).containsExactly(false, true);
    withDefault =
        views(run("_saved-views-default", Map.of("scope", "/orders", "name", "Open ACME"), me));
    assertThat(withDefault).extracting(v -> v.get("isDefault")).containsExactly(true, false);
    var none = new HashMap<String, Object>();
    none.put("scope", "/orders");
    none.put("name", null);
    assertThat(views(run("_saved-views-default", none, me)))
        .extracting(v -> v.get("isDefault"))
        .containsExactly(false, false);

    // replacing by name keeps one entry
    views(run("_saved-views-save", save("/orders", "Mine", Map.of("owner", "you")), me));
    var replaced = views(run("_saved-views-list", Map.of("scope", "/orders"), me));
    assertThat(replaced).hasSize(2);
    assertThat(replaced.get(1).get("values")).isEqualTo(Map.of("owner", "you"));

    var afterDelete =
        views(run("_saved-views-delete", Map.of("scope", "/orders", "name", "Mine"), me));
    assertThat(afterDelete).extracting(v -> v.get("name")).containsExactly("Open ACME");
    assertThat(views(run("_saved-views-list", Map.of("scope", "/invoices"), me)))
        .as("another listing")
        .isEmpty();
  }

  @Test
  void aViewIsRenamedKeepingItsValuesSortColumnsPageSizeAndStar() {
    var me = someone();
    var values = new LinkedHashMap<String, Object>();
    values.put("status", "OPEN");
    values.put("_sort", List.of("total:descending"));
    values.put("_columnOrder", List.of("total", "customer"));
    values.put("_hiddenColumns", List.of("notes"));
    values.put("_pageSize", 50);
    views(run("_saved-views-save", save("/orders", "Big", values), me));
    views(run("_saved-views-save", save("/orders", "Other", Map.of("x", 1)), me));
    views(run("_saved-views-default", Map.of("scope", "/orders", "name", "Big"), me));
    var renamed =
        views(
            run(
                "_saved-views-rename",
                Map.of("scope", "/orders", "name", "Big", "newName", " Big orders "),
                me));
    assertThat(renamed)
        .extracting(v -> v.get("name"))
        .containsExactlyInAnyOrder("Big orders", "Other");
    var big = renamed.stream().filter(v -> "Big orders".equals(v.get("name"))).findFirst().get();
    assertThat(big).containsEntry("isDefault", true).containsEntry("values", values);
    assertThat(
            message(
                run(
                    "_saved-views-rename",
                    Map.of("scope", "/orders", "name", "Other", "newName", "Big orders"),
                    me)))
        .isEqualTo("A view with that name already exists.");
    assertThat(
            message(
                run(
                    "_saved-views-rename",
                    Map.of("scope", "/orders", "name", "Gone", "newName", "X"),
                    me)))
        .isEqualTo("That view no longer exists.");
  }

  @Test
  void aCallerNeverSeesSomebodyElsesViews() {
    var ana = someone();
    var bob = someone();
    views(run("_saved-views-save", save("/orders", "Ana's", Map.of("searchText", "x")), ana));
    assertThat(views(run("_saved-views-list", Map.of("scope", "/orders"), bob))).isEmpty();
    // the owner is never a parameter: naming one changes nothing
    var p = new HashMap<String, Object>(Map.of("scope", "/orders", "owner", "sv-user-1"));
    assertThat(views(run("_saved-views-list", p, bob))).isEmpty();
    views(run("_saved-views-delete", Map.of("scope", "/orders", "name", "Ana's"), bob));
    assertThat(views(run("_saved-views-list", Map.of("scope", "/orders"), ana))).hasSize(1);
  }

  @Test
  void anonymousCallersAndBrowserStorageAreRefused() {
    assertThatThrownBy(() -> run("_saved-views-list", Map.of("scope", "/orders"), Map.of()))
        .isInstanceOf(MateuForbiddenException.class);
    System.setProperty(SavedViews.STORAGE_PROPERTY, "browser");
    assertThatThrownBy(() -> run("_saved-views-list", Map.of("scope", "/orders"), someone()))
        .isInstanceOf(MateuForbiddenException.class);
  }

  @Test
  void whatTheBrowserSendsIsChecked() {
    var me = someone();
    assertThat(message(run("_saved-views-save", save("/orders", "  ", Map.of("a", "b")), me)))
        .isEqualTo("Give the view a name.");
    assertThat(
            message(
                run("_saved-views-save", save("/orders", "x".repeat(101), Map.of("a", "b")), me)))
        .isEqualTo("That name is too long.");
    assertThat(message(run("_saved-views-save", save("/orders", "Empty", Map.of("a", "")), me)))
        .isEqualTo("Apply some filters first.");
    assertThat(
            message(
                run(
                    "_saved-views-save",
                    save("/orders", "Nested", Map.of("a", Map.of("b", 1))),
                    me)))
        .isEqualTo("That view cannot be saved.");
    assertThat(
            message(
                run(
                    "_saved-views-save",
                    save("/orders", "Huge", Map.of("a", "y".repeat(2001))),
                    me)))
        .isEqualTo("That view cannot be saved.");
    assertThat(message(run("_saved-views-list", Map.of("scope", ""), me)))
        .isEqualTo("Which listing?");
    assertThat(message(run("_saved-views-default", Map.of("scope", "/orders", "name", "Nope"), me)))
        .isEqualTo("That view no longer exists.");
    assertThat(views(run("_saved-views-list", Map.of("scope", "/orders"), me))).isEmpty();
  }

  @Test
  void aListingKeepsAtMostFiftyViews() {
    var me = someone();
    for (int i = 0; i < SavedViews.MAX_VIEWS_PER_LISTING; i++) {
      views(run("_saved-views-save", save("/many", "v" + i, Map.of("n", i)), me));
    }
    assertThat(message(run("_saved-views-save", save("/many", "one more", Map.of("n", 0)), me)))
        .isEqualTo("This listing has too many saved views. Delete some first.");
    // replacing one that exists is still fine
    assertThat(views(run("_saved-views-save", save("/many", "v0", Map.of("n", 99)), me)))
        .hasSize(SavedViews.MAX_VIEWS_PER_LISTING);
  }
}
