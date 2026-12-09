package io.mateu.core.application;

import static io.mateu.core.application.CollectionDetailSyncTest.collection;
import static io.mateu.core.application.CollectionDetailSyncTest.rowsOf;
import static org.assertj.core.api.Assertions.assertThat;

import io.mateu.core.infra.declarative.orchestrators.collectiondetail.CollectionDetail;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.EmptyStateDto;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.dtos.UIIncrementDto;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.Text;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.interfaces.HttpRequest;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

/**
 * A collection-detail page over a HIERARCHICAL dataset: the same listing, drawn in its tree layout
 * (rows carry their {@code children}); the search keeps the ancestors of every match; a group node
 * that is not selectable does not open.
 */
class CollectionDetailTreeSyncTest {

  record Node(String id, String name, List<Node> children) {
    Node(String id, String name) {
      this(id, name, List.of());
    }
  }

  static final List<Node> CATALOGUE =
      List.of(
          new Node(
              "rooms",
              "Rooms",
              List.of(
                  new Node("double", "Double room"),
                  new Node(
                      "suites",
                      "Suites",
                      List.of(
                          new Node("junior", "Junior suite"), new Node("royal", "Royal suite"))))),
          new Node("spa", "Spa", List.of(new Node("massage", "Massage"))));

  @UI("/catalogue-tree")
  @Title("Catalogue")
  public static class CatalogueTree extends CollectionDetail<Node> {

    @Override
    protected List<Node> rows(String searchText, HttpRequest httpRequest) {
      return CATALOGUE;
    }

    @Override
    protected List<Node> childrenOf(Node node) {
      return node.children();
    }

    @Override
    protected boolean selectable(Node node) {
      return node.children().isEmpty();
    }

    @Override
    protected String idOf(Node node) {
      return node.id();
    }

    @Override
    protected String titleOf(Node node) {
      return node.name();
    }

    @Override
    protected Component detail(Node node, HttpRequest httpRequest) {
      return Text.builder().text("Detail of " + node.name()).build();
    }
  }

  static TestMateu mateu;

  @BeforeAll
  static void boot() {
    mateu = TestMateu.withUis(CatalogueTree.class);
  }

  @AfterAll
  static void shutdown() {
    mateu.close();
  }

  private UIIncrementDto run(
      String actionId, Map<String, Object> state, Map<String, Object> parameters) {
    return mateu.run(
        RunActionRqDto.builder()
            .route("/catalogue-tree")
            .consumedRoute("/catalogue-tree")
            .serverSideType(CatalogueTree.class.getName())
            .actionId(actionId)
            .initiatorComponentId("c1_app")
            .componentState(state)
            .parameters(parameters)
            .build());
  }

  @SuppressWarnings("unchecked")
  private static List<Map<String, Object>> childrenOf(Map<String, Object> row) {
    return (List<Map<String, Object>>) row.get("children");
  }

  @Test
  void aHierarchyIsDrawnByTheListingsTreeLayout() {
    var increment = mateu.sync("/catalogue-tree");
    var listing = collection(increment);
    assertThat(listing.gridLayout()).isEqualTo("tree");
    // every node counts
    assertThat(listing.subtitle()).isEqualTo("7 items");
    var roots = rowsOf(increment);
    assertThat(roots).extracting(row -> row.get("title")).containsExactly("Rooms", "Spa");
    var rooms = roots.get(0);
    assertThat(rooms).containsEntry("viewable", false);
    assertThat(childrenOf(rooms))
        .extracting(row -> row.get("title"))
        .containsExactly("Double room", "Suites");
    var suites = childrenOf(rooms).get(1);
    assertThat(childrenOf(suites))
        .extracting(row -> row.get("id"))
        .containsExactly("junior", "royal");
    // a leaf carries an empty children list and opens
    assertThat(childrenOf(childrenOf(suites).get(0))).isEmpty();
    assertThat(childrenOf(suites).get(0)).doesNotContainKey("viewable");
  }

  @Test
  void openingANestedNodeShowsItsDetail() {
    var increment = run("view", Map.of(), Map.of("id", "royal"));
    var root = increment.fragments().get(0).component();
    assertThat(FieldKindsSyncTest.collect(root, EmptyStateDto.class)).isEmpty();
    assertThat(FieldKindsSyncTest.collect(root, io.mateu.dtos.TextDto.class))
        .anySatisfy(text -> assertThat(text.text()).isEqualTo("Detail of Royal suite"));
  }

  @Test
  void theSearchKeepsTheAncestorsOfEveryMatch() {
    var increment = run("filterCollection", Map.of("search", "royal"), Map.of());
    var roots = rowsOf(increment);
    assertThat(roots).extracting(row -> row.get("title")).containsExactly("Rooms");
    assertThat(childrenOf(roots.get(0)))
        .extracting(row -> row.get("title"))
        .containsExactly("Suites");
    assertThat(childrenOf(childrenOf(roots.get(0)).get(0)))
        .extracting(row -> row.get("title"))
        .containsExactly("Royal suite");
    assertThat(collection(increment).subtitle()).isEqualTo("3 items");
  }

  @Test
  void theListingsOwnSearchAnswersTheSameDataset() {
    var increment = run("search", Map.of(), Map.of("crudId", "collection"));
    assertThat(rowsOf(increment))
        .extracting(row -> row.get("title"))
        .containsExactly("Rooms", "Spa");
  }
}
