package io.mateu.sample1;

import io.mateu.uidl.annotations.Priority;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.ListingData;
import io.mateu.uidl.data.SearchRequest;
import io.mateu.uidl.fluent.GridLayout;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.Listing;
import java.util.List;

/**
 * {@code gridLayouts()}: the USER switches the results between a table, a list and cards — the
 * first one is the default, the choice is remembered for this listing (and kept in a saved view).
 */
@UI("/result-views")
@Title("Products")
public class SwitchableProducts implements Listing<SwitchableProducts.Product> {

  public record Product(
      @Priority(value = 1, identifier = true) String name,
      @Priority(2) String category,
      Double price,
      Integer stock) {}

  static final List<Product> PRODUCTS =
      List.of(
          new Product("Oak desk", "Furniture", 349.0, 12),
          new Product("Office chair", "Furniture", 189.0, 40),
          new Product("Desk lamp", "Lighting", 39.5, 85),
          new Product("Floor lamp", "Lighting", 120.0, 9),
          new Product("Bookshelf", "Furniture", 210.0, 17),
          new Product("Gift card", "Gifts", 50.0, 500));

  @Override
  public ListingData<Product> search(SearchRequest request, HttpRequest httpRequest) {
    return ListingData.from(PRODUCTS);
  }

  @Override
  public List<GridLayout> gridLayouts() {
    return List.of(GridLayout.table, GridLayout.list, GridLayout.cards);
  }
}
