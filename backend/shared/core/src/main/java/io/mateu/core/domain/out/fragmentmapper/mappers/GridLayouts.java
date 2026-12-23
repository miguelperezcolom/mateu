package io.mateu.core.domain.out.fragmentmapper.mappers;

import io.mateu.uidl.fluent.GridLayout;
import java.util.ArrayList;
import java.util.List;

/**
 * The user-switchable layouts of a listing ({@code Listing.gridLayouts()}), as the wire carries
 * them: {@code gridLayout} is the default the listing opens with, {@code gridLayouts} the choices
 * the view switcher offers.
 *
 * <p>Only {@code table}, {@code list}, {@code cards} and {@code masterDetail} are ways of LOOKING
 * at the same rows; {@code auto} is not a layout and {@code tree} is a shape of the data, so
 * neither is offered, and a tree listing offers no switcher at all. A declared {@code gridLayout}
 * the list leaves out is offered first (it is the default). Fewer than two choices = no switcher.
 */
final class GridLayouts {

  private GridLayouts() {}

  private static boolean switchable(GridLayout layout) {
    return layout != null && layout != GridLayout.auto && layout != GridLayout.tree;
  }

  /** The choices the switcher offers, in order; null when there is nothing to switch between. */
  static List<String> offered(GridLayout declared, List<GridLayout> layouts) {
    if (declared == GridLayout.tree || layouts == null || layouts.isEmpty()) {
      return null;
    }
    var offered = new ArrayList<GridLayout>();
    // a declared default the list leaves out is still a choice: the first one
    if (switchable(declared) && !layouts.contains(declared)) {
      offered.add(declared);
    }
    for (var layout : layouts) {
      if (switchable(layout) && !offered.contains(layout)) {
        offered.add(layout);
      }
    }
    return offered.size() < 2 ? null : offered.stream().map(Enum::name).toList();
  }

  /** The layout the listing opens with: the declared one, else the first offered one. */
  static String defaultOf(GridLayout declared, List<GridLayout> layouts) {
    if (declared != null && declared != GridLayout.auto) {
      return declared.name();
    }
    var offered = offered(declared, layouts);
    return offered != null ? offered.get(0) : GridLayout.auto.name();
  }
}
