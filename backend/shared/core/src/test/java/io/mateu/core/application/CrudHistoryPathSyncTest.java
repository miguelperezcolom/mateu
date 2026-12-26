package io.mateu.core.application;

import static org.assertj.core.api.Assertions.assertThat;

import io.mateu.core.infra.declarative.orchestrators.crud.AutoCrud;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.dtos.UICommandTypeDto;
import io.mateu.dtos.UIIncrementDto;
import io.mateu.uidl.annotations.Menu;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.interfaces.CrudStore;
import io.mateu.uidl.interfaces.Identifiable;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * The address bar after a crud action, when the crud is mounted UNDER a menu rather than at the
 * root of its app.
 *
 * <p>That distinction is the whole point: a crud declared {@code @UI("/items")} is its own root, so
 * its component route is empty and prepending nothing is right. Mounted under a menu it sits at
 * {@code /shop/products}, and every url it pushes has to carry that prefix — otherwise opening a
 * record and pressing Edit leaves the browser on {@code /p1/edit}, a url that 404s on reload and is
 * useless to paste to anyone.
 */
class CrudHistoryPathSyncTest {

  public static class Product implements Identifiable {
    String id;
    String name;

    public Product() {}

    public Product(String id, String name) {
      this.id = id;
      this.name = name;
    }

    @Override
    public String id() {
      return id;
    }

    @Override
    public String toString() {
      return name;
    }
  }

  static final List<Product> PRODUCTS = new ArrayList<>();

  public static class ProductsCrud extends AutoCrud<Product> {
    @Override
    public CrudStore<Product> store() {
      return new CrudStore<>() {
        @Override
        public Optional<Product> findById(String id) {
          return PRODUCTS.stream().filter(p -> p.id().equals(id)).findFirst();
        }

        @Override
        public String save(Product entity) {
          if (entity.id == null || entity.id.isBlank()) {
            entity.id = UUID.randomUUID().toString();
            PRODUCTS.add(entity);
          } else {
            PRODUCTS.replaceAll(p -> p.id().equals(entity.id()) ? entity : p);
          }
          return entity.id;
        }

        @Override
        public List<Product> findAll() {
          return PRODUCTS;
        }

        @Override
        public void deleteAllById(List<String> selectedIds) {
          PRODUCTS.removeIf(p -> selectedIds.contains(p.id()));
        }
      };
    }
  }

  @SuppressWarnings("unused")
  public static class ShopMenu {
    @Menu ProductsCrud products;
  }

  @UI("/_shop")
  @Title("Shop")
  public static class ShopHome {
    @Menu ShopMenu shop;
  }

  /** The other mounting: its own root, where an empty component route is the correct answer. */
  @UI("/root-products")
  @Title("Products")
  public static class RootProductsCrud extends ProductsCrud {}

  static TestMateu mateu;

  @BeforeAll
  static void boot() {
    mateu = TestMateu.withUis(ShopHome.class, RootProductsCrud.class);
  }

  @AfterAll
  static void shutdown() {
    mateu.close();
  }

  @BeforeEach
  void resetData() {
    PRODUCTS.clear();
    PRODUCTS.add(new Product("p1", "Anchovies"));
  }

  /** What the browser sends for a toolbar action: the url it is on, and no consumed route. */
  private UIIncrementDto runAction(String actionId, String route) {
    return runAction(actionId, route, "p1");
  }

  private UIIncrementDto runAction(String actionId, String route, String id) {
    return mateu.run(
        RunActionRqDto.builder()
            .route(route)
            .consumedRoute("")
            .serverSideType(ProductsCrud.class.getName())
            .actionId(actionId)
            .initiatorComponentId("c1_app")
            .componentState(Map.of("id", id))
            .parameters(Map.of())
            .build());
  }

  private static String pushedPath(UIIncrementDto increment) {
    return increment.commands().stream()
        .filter(c -> c.type() == UICommandTypeDto.PushStateToHistory)
        .map(c -> String.valueOf(c.data()))
        .findFirst()
        .orElse(null);
  }

  /**
   * All four navigations a crud offers, because the defect is not in one of them: every action that
   * pushes a url pushed it component-relative, while the route LOAD path pushes it absolute. The
   * same {@code PushStateToHistory} channel carrying sometimes one and sometimes the other is the
   * actual bug; fixing only the one that was reported would leave the channel ambiguous.
   */
  @Test
  void openingARecordFromTheListKeepsTheMenuPrefix() {
    assertThat(pushedPath(runAction("view", "/shop/products"))).isEqualTo("/shop/products/p1");
  }

  @Test
  void editingARecordKeepsTheMenuPrefix() {
    assertThat(pushedPath(runAction("edit", "/shop/products/p1")))
        .isEqualTo("/shop/products/p1/edit");
  }

  @Test
  void creatingKeepsTheMenuPrefix() {
    assertThat(pushedPath(runAction("new", "/shop/products"))).isEqualTo("/shop/products/new");
  }

  /**
   * Cancelling an edit goes back to the record, under the menu prefix too. (This used to send
   * {@code cancel}, which is no crud action: it failed with an error and pushed nothing, which the
   * test read as "cancelling pushes no url".)
   */
  @Test
  void cancellingAnEditGoesBackToTheRecordKeepingTheMenuPrefix() {
    assertThat(pushedPath(runAction("cancel-edit", "/shop/products/p1/edit")))
        .isEqualTo("/shop/products/p1");
  }

  /**
   * Saving leaves the edit form, so the browser is on {@code .../p1/edit} while the route being
   * navigated to is the record. Both tails have to come off for the mount to be found.
   */
  @Test
  void savingFromTheEditFormKeepsTheMenuPrefix() {
    assertThat(pushedPath(runAction("save", "/shop/products/p1/edit")))
        .isEqualTo("/shop/products/p1");
  }

  /** The state of the page {@code actionId} leaves on screen: what the browser sends next. */
  @SuppressWarnings("unchecked")
  private Map<String, Object> stateAfter(String actionId, String route, String id) {
    return runAction(actionId, route, id).fragments().stream()
        .map(f -> f.state())
        .filter(state -> state instanceof Map<?, ?> map && map.get("_route") != null)
        .map(state -> (Map<String, Object>) state)
        .findFirst()
        .orElseThrow();
  }

  private String pushedFrom(
      String route, String actionId, Class<?> crud, Map<String, Object> state) {
    return pushedPath(
        mateu.run(
            RunActionRqDto.builder()
                .route(route)
                .consumedRoute("")
                .serverSideType(crud.getName())
                .actionId(actionId)
                .initiatorComponentId("c1_app")
                .componentState(state)
                .parameters(Map.of())
                .build()));
  }

  /**
   * The arrow beside a record's title: the list shows again, and the address has to be the list's.
   * It stayed at the record, and a reload opened the record again.
   */
  @Test
  void goingBackFromARecordLeavesTheListsAddress() {
    var record = stateAfter("view", "/shop/products", "p1");
    assertThat(pushedFrom("/shop/products/p1", "cancel-view", ProductsCrud.class, record))
        .isEqualTo("/shop/products");
    assertThat(pushedFrom("/shop/products/p1?tab=notes", "cancel-view", ProductsCrud.class, record))
        .isEqualTo("/shop/products");
  }

  @Test
  void goingBackFromAnEditorOrANewRecordLeavesTheListsAddress() {
    var editor = stateAfter("edit", "/shop/products/p1", "p1");
    assertThat(pushedFrom("/shop/products/p1/edit", "cancel-view", ProductsCrud.class, editor))
        .isEqualTo("/shop/products");
    assertThat(
            pushedFrom(
                "/shop/products/new", "cancel-new", ProductsCrud.class, Map.of("_route", "/new")))
        .isEqualTo("/shop/products");
  }

  @Test
  void goingBackTakesAnIdWithSlashesOffWhole() {
    PRODUCTS.add(new Product("a/b/c", "Composite"));
    var record = stateAfter("view", "/shop/products", "a/b/c");
    assertThat(pushedFrom("/shop/products/a/b/c", "cancel-view", ProductsCrud.class, record))
        .isEqualTo("/shop/products");
  }

  /** A form that sends its record's own fields and not where the view is. */
  @Test
  void goingBackFindsTheRecordByItsIdFieldToo() {
    assertThat(
            pushedFrom(
                "/shop/products/p1/edit",
                "cancel-view",
                ProductsCrud.class,
                Map.of("idFieldForRow", "id", "id", "p1", "name", "Anchovies")))
        .isEqualTo("/shop/products");
  }

  /** Nothing to take off: what ends the address is the list, whatever it is called. */
  @Test
  void aListAlreadyAtItsAddressStaysThere() {
    assertThat(
            pushedFrom(
                "/shop/products",
                "cancel-view",
                ProductsCrud.class,
                Map.of("_route", "/list", "idFieldForRow", "id", "id", "products")))
        .isEqualTo("/shop/products");
  }

  /** A record with the list's own name, and one called "list". */
  @Test
  void onlyTheRecordIsTakenOff() {
    PRODUCTS.add(new Product("products", "Same name"));
    PRODUCTS.add(new Product("list", "List"));
    for (var id : List.of("products", "list")) {
      var record = stateAfter("view", "/shop/products", id);
      assertThat(pushedFrom("/shop/products/" + id, "cancel-view", ProductsCrud.class, record))
          .as(id)
          .isEqualTo("/shop/products");
    }
  }

  @Test
  void goingBackToAListAtItsAppsRootPushesTheRoot() {
    var increment =
        mateu.run(
            RunActionRqDto.builder()
                .route("/root-products/p1")
                .consumedRoute("/root-products")
                .serverSideType(RootProductsCrud.class.getName())
                .actionId("cancel-view")
                .initiatorComponentId("c2_app")
                .componentState(Map.of("_route", "/p1", "id", "p1"))
                .parameters(Map.of())
                .build());
    assertThat(pushedPath(increment)).isIn("", "/");
    assertThat(pushedFrom("/p1", "cancel-view", RootProductsCrud.class, Map.of("_route", "/p1")))
        .isIn("", "/");
  }

  /**
   * An id with slashes in it — a composite key such as {@code MISSING_MAPPING/chain/BOARD/AD} —
   * spans several segments of the url. The mount has to come off by the whole id, not by the first
   * segment of it: taking only the first left the id on the mount, and Edit pushed {@code
   * /shop/products/a/b/c/a/b/c/edit}, which resolves to nothing.
   */
  @Test
  void anIdWithSlashesIsTakenOffTheMountWhole() {
    PRODUCTS.add(new Product("a/b/c", "Composite"));

    assertThat(pushedPath(runAction("view", "/shop/products", "a/b/c")))
        .isEqualTo("/shop/products/a/b/c");
    assertThat(pushedPath(runAction("edit", "/shop/products/a/b/c", "a/b/c")))
        .isEqualTo("/shop/products/a/b/c/edit");
    assertThat(pushedPath(runAction("save", "/shop/products/a/b/c/edit", "a/b/c")))
        .isEqualTo("/shop/products/a/b/c");
  }

  /**
   * A crud that IS its own root legitimately has an empty component route, and prepending nothing
   * is the right answer there. This is the case the whole existing test suite exercises, and the
   * one a fix for the above must not disturb.
   */
  @Test
  void aRootMountedCrudStillPushesItsPlainRoute() {
    var increment =
        mateu.run(
            RunActionRqDto.builder()
                .route("/root-products/p1")
                .consumedRoute("/root-products")
                .serverSideType(RootProductsCrud.class.getName())
                .actionId("edit")
                .initiatorComponentId("c2_app")
                .componentState(Map.of("id", "p1"))
                .parameters(Map.of())
                .build());

    assertThat(pushedPath(increment)).isEqualTo("/p1/edit");
  }

  /**
   * A crud that is its own page, opened from a listing whose filters, page and sort are in the
   * query string — the url a reload or a shared link brings back. The browser sends that url as the
   * route; the query is not where the crud is mounted, so the record must not be pushed under it
   * ({@code /?page=1/p1}, which the browser then turned into {@code /root-products/?page=1/p1}).
   */
  @Test
  void openingARecordFromAFilteredListingLeavesTheQueryOutOfThePath() {
    var increment =
        mateu.run(
            RunActionRqDto.builder()
                .route("/?page=1&sort=name:ascending")
                .consumedRoute("")
                .serverSideType(RootProductsCrud.class.getName())
                .actionId("view")
                .initiatorComponentId("c4_app")
                .componentState(Map.of("id", "p1"))
                .parameters(Map.of())
                .build());

    assertThat(pushedPath(increment)).isEqualTo("/p1");
  }

  /**
   * A route that carries filters in its query string, which is how a generated navigation asks for
   * a filtered listing — "show me the cancelled ones" becomes {@code
   * /shop/products?status=CANCELLED}.
   *
   * <p>The view's own route must be the path remainder, never the query: the browser round-trips it
   * and appends it to a url that already carries the query, and the doubled {@code ?a=1?a=1} parses
   * as ONE parameter whose value holds the second copy. On a deployment that showed up as a filter
   * chip reading {@code Status: CANCELLED?status=CANCELLED}, matching nothing.
   */
  @Test
  void aFilteredRouteDoesNotMakeTheQueryStringTheViewsRoute() {
    var increment =
        mateu.run(
            RunActionRqDto.builder()
                .route("/shop/products?status=CANCELLED")
                .consumedRoute("")
                // The PARENT home, which is what a generated navigation names: the app resolves
                // the route down to the crud. Naming the crud itself skips the branch entirely.
                .serverSideType(ShopHome.class.getName())
                .actionId("")
                .initiatorComponentId("c3_app")
                .componentState(Map.of())
                .parameters(Map.of())
                .build());

    assertThat(routeInState(increment)).isNotNull().doesNotContain("?");
  }

  /** The view's own route, as it travels back in the fragment state the browser round-trips. */
  private static String routeInState(UIIncrementDto increment) {
    for (var fragment : increment.fragments()) {
      if (fragment.state() instanceof Map<?, ?> state && state.get("_route") != null) {
        return String.valueOf(state.get("_route"));
      }
    }
    return null;
  }
}
