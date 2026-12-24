package io.mateu.core.infra.declarative.orchestrators.itemoverview;

import static io.mateu.core.domain.out.componentmapper.FieldMetadataExtractor.getLabel;
import static io.mateu.core.infra.reflection.read.AllFieldsProvider.getAllFields;

import io.mateu.core.infra.reflection.MetaAnnotations;
import io.mateu.uidl.annotations.Panel;
import io.mateu.uidl.data.Card;
import io.mateu.uidl.data.GridTrack;
import io.mateu.uidl.data.ResponsiveGrid;
import io.mateu.uidl.data.Slotted;
import io.mateu.uidl.data.Tab;
import io.mateu.uidl.data.TabLayout;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.interfaces.ComponentTreeSupplier;
import io.mateu.uidl.interfaces.HttpRequest;
import java.lang.reflect.Field;
import java.lang.reflect.Modifier;
import java.util.ArrayList;
import java.util.List;

/**
 * Item overview page (Redwood item-overview template): the item's key information stays pinned in a
 * left-hand panel while the rest of the page is organised in tabs on the right.
 *
 * <ul>
 *   <li>The first component field without {@link Panel} is the <b>key-info panel</b> (left,
 *       sticky).
 *   <li>Each component field annotated with {@link Panel} becomes a <b>tab</b> (label = {@code
 *       title}, defaulting to the field label).
 * </ul>
 *
 * Populate the fields in the constructor or field initializers. Override {@link #panelWidth()} to
 * change the key-info panel width.
 */
public abstract class ItemOverview implements ComponentTreeSupplier {

  /** CSS width of the left key-info panel. */
  protected String panelWidth() {
    return "22rem";
  }

  @Override
  public String style() {
    return null;
  }

  @Override
  public Component component(HttpRequest httpRequest) {
    Component keyInfo = null;
    List<Tab> tabs = new ArrayList<>();
    for (Field field : getAllFields(getClass())) {
      if (Modifier.isStatic(field.getModifiers())) {
        continue;
      }
      if (!io.mateu.core.domain.FieldAccess.mayRead(this, field, httpRequest)) {
        continue; // drawn as a tile, it is still a field the caller may not read
      }
      field.setAccessible(true);
      Object value;
      try {
        value = field.get(this);
      } catch (IllegalAccessException e) {
        throw new RuntimeException(
            e); // field was just setAccessible(true) → effectively unreachable
      }
      if (!(value instanceof Component component)) {
        continue;
      }
      Panel panel = MetaAnnotations.find(field, Panel.class);
      if (panel == null) {
        if (keyInfo == null) {
          keyInfo = component;
        }
        continue;
      }
      tabs.add(new Tab(!panel.title().isEmpty() ? panel.title() : getLabel(field), component));
    }
    var tabLayout = TabLayout.builder().id("item-tabs").tabs(tabs).build();
    if (keyInfo == null) {
      // Degenerate: no key-info panel → just the tabs (no two-region template to build).
      return tabLayout;
    }
    // The screen IS a template + slots (coherence-plan #7) on the one responsive grid (#9): a
    // "keyinfo tabs" template whose fixed-width key-info column is pinned (a sticky slot) beside
    // the
    // free-space tabbed column — replacing the bespoke sticky ContentLayout. Layout (the areas and
    // which one sticks) is separated from content (the slots).
    return new ResponsiveGrid(
        id(),
        List.of(GridTrack.fixed(panelWidth()), GridTrack.fill()),
        null,
        List.of(
            new Slotted("keyinfo", Card.builder().id("key-info").content(keyInfo).build()),
            new Slotted("tabs", tabLayout)),
        null,
        "48rem",
        "\"keyinfo tabs\"",
        List.of("keyinfo"),
        null);
  }
}
