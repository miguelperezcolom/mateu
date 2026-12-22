package io.mateu.core.application;

import static org.assertj.core.api.Assertions.assertThat;

import io.mateu.core.infra.declarative.orchestrators.crud.AutoCrud;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.CrudlDto;
import io.mateu.dtos.UIIncrementDto;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.ListingData;
import io.mateu.uidl.data.SearchRequest;
import io.mateu.uidl.fluent.GridLayout;
import io.mateu.uidl.interfaces.CrudStore;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.Identifiable;
import io.mateu.uidl.interfaces.Listing;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

/**
 * User-switchable result views: a listing declares the layouts the USER may switch between ({@code
 * gridLayouts()}); the wire carries them as {@code gridLayouts} with {@code gridLayout} the default
 * the listing opens with.
 */
class GridLayoutsSyncTest {

  public record Product(String name, String category, Double price) {}

  abstract static class Products implements Listing<Product> {
    @Override
    public ListingData<Product> search(SearchRequest request, HttpRequest httpRequest) {
      return ListingData.from(
          List.of(new Product("Desk", "Furniture", 199.0), new Product("Lamp", "Lighting", 39.0)));
    }
  }

  @UI("/switchable")
  @Title("Products")
  public static class Switchable extends Products {
    @Override
    public List<GridLayout> gridLayouts() {
      return List.of(GridLayout.table, GridLayout.list, GridLayout.cards);
    }
  }

  @UI("/declared-default")
  @Title("Products")
  public static class DeclaredDefault extends Products {
    @Override
    public GridLayout gridLayout() {
      return GridLayout.cards;
    }

    @Override
    public List<GridLayout> gridLayouts() {
      return List.of(GridLayout.table, GridLayout.masterDetail);
    }
  }

  @UI("/listed-default")
  @Title("Products")
  public static class ListedDefault extends Products {
    @Override
    public GridLayout gridLayout() {
      return GridLayout.list;
    }

    @Override
    public List<GridLayout> gridLayouts() {
      return List.of(GridLayout.table, GridLayout.list, GridLayout.cards);
    }
  }

  @UI("/single")
  @Title("Products")
  public static class Single extends Products {
    @Override
    public List<GridLayout> gridLayouts() {
      return List.of(GridLayout.cards, GridLayout.tree, GridLayout.auto, GridLayout.cards);
    }
  }

  @UI("/plain")
  @Title("Products")
  public static class Plain extends Products {}

  public static class Item implements Identifiable {
    String id;
    String name;

    public Item() {}

    public Item(String id, String name) {
      this.id = id;
      this.name = name;
    }

    @Override
    public String id() {
      return id;
    }
  }

  @UI("/items")
  @Title("Items")
  public static class ItemsCrud extends AutoCrud<Item> {
    @Override
    public List<GridLayout> gridLayouts() {
      return List.of(GridLayout.cards, GridLayout.table);
    }

    @Override
    public CrudStore<Item> store() {
      return new CrudStore<>() {
        @Override
        public Optional<Item> findById(String id) {
          return Optional.empty();
        }

        @Override
        public String save(Item entity) {
          return entity.id;
        }

        @Override
        public List<Item> findAll() {
          return List.of(new Item("1", "First"));
        }

        @Override
        public void deleteAllById(List<String> selectedIds) {}
      };
    }
  }

  static TestMateu mateu;

  @BeforeAll
  static void boot() {
    mateu =
        TestMateu.withUis(
            Switchable.class,
            DeclaredDefault.class,
            ListedDefault.class,
            Single.class,
            Plain.class,
            ItemsCrud.class);
  }

  static CrudlDto listing(UIIncrementDto increment) {
    var listings =
        FieldKindsSyncTest.collect(increment.fragments().get(0).component(), CrudlDto.class);
    assertThat(listings).hasSize(1);
    return listings.get(0);
  }

  @Test
  void theFirstDeclaredLayoutIsTheDefault() {
    var listing = listing(mateu.sync("/switchable"));
    assertThat(listing.gridLayouts()).containsExactly("table", "list", "cards");
    assertThat(listing.gridLayout()).isEqualTo("table");
  }

  @Test
  void aDeclaredGridLayoutIsTheDefaultAndOfferedFirstWhenTheListLeavesItOut() {
    var listing = listing(mateu.sync("/declared-default"));
    assertThat(listing.gridLayout()).isEqualTo("cards");
    assertThat(listing.gridLayouts()).containsExactly("cards", "table", "masterDetail");
  }

  @Test
  void aDeclaredGridLayoutTheListHoldsKeepsTheDevelopersOrder() {
    var listing = listing(mateu.sync("/listed-default"));
    assertThat(listing.gridLayout()).isEqualTo("list");
    assertThat(listing.gridLayouts()).containsExactly("table", "list", "cards");
  }

  @Test
  void treeAutoAndDuplicatesAreNotChoicesAndOneChoiceIsNoSwitcher() {
    var listing = listing(mateu.sync("/single"));
    assertThat(listing.gridLayouts()).isNull();
    assertThat(listing.gridLayout()).isEqualTo("auto");
  }

  @Test
  void aListingThatDeclaresNothingOffersNoSwitcher() {
    var listing = listing(mateu.sync("/plain"));
    assertThat(listing.gridLayouts()).isNull();
    assertThat(listing.gridLayout()).isEqualTo("auto");
  }

  @Test
  void aCrudOffersItsLayoutsToo() {
    var listing =
        listing(
            mateu.run(
                io.mateu.dtos.RunActionRqDto.builder()
                    .route("/items")
                    .consumedRoute("/items")
                    .serverSideType(ItemsCrud.class.getName())
                    .actionId("")
                    .initiatorComponentId("c1_app")
                    .componentState(java.util.Map.of())
                    .build()));
    assertThat(listing.gridLayouts()).containsExactly("cards", "table");
    assertThat(listing.gridLayout()).isEqualTo("cards");
  }
}
