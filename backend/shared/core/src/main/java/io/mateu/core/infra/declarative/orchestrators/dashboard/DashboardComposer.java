package io.mateu.core.infra.declarative.orchestrators.dashboard;

import static io.mateu.core.domain.out.componentmapper.FieldMetadataExtractor.getLabel;
import static io.mateu.core.infra.reflection.read.AllFieldsProvider.getAllFields;

import io.mateu.core.domain.out.componentmapper.ArchetypeAdvisor;
import io.mateu.core.infra.reflection.MetaAnnotations;
import io.mateu.uidl.annotations.Panel;
import io.mateu.uidl.data.DashboardPanel;
import io.mateu.uidl.data.GridTrack;
import io.mateu.uidl.data.MetricCard;
import io.mateu.uidl.data.ResponsiveGrid;
import io.mateu.uidl.data.Scoreboard;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.interfaces.HttpRequest;
import java.lang.reflect.Field;
import java.lang.reflect.Modifier;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/**
 * The {@link Dashboard} composition, extracted so it works over ANY instance declaring the same
 * field conventions: consecutive {@link MetricCard} fields group into a {@link Scoreboard} band,
 * {@code @Panel} component fields become titled {@link DashboardPanel} tiles, other component
 * fields land on the grid as-is. Used by the {@link Dashboard} archetype (subclassing) and by
 * page-level inference ({@code @AutoPage}) to render a plain class as a dashboard.
 */
public final class DashboardComposer {

  public static Component compose(Object host, String id, int columns) {
    return compose(host, id, columns, false);
  }

  /** As {@link #compose(Object, String, int)}, with only the tiles the caller may read. */
  public static Component compose(Object host, String id, int columns, HttpRequest httpRequest) {
    return compose(host, id, columns, false, httpRequest);
  }

  /** As {@link #compose(Object, String, int)}, with the tiles reorderable by the viewer. */
  public static Component compose(Object host, String id, int columns, boolean reorderable) {
    return compose(host, id, columns, reorderable, null);
  }

  /**
   * As {@link #compose(Object, String, int, boolean)}, with only the tiles the caller may read.
   * With no request, none that has an {@code @EyesOnly}.
   */
  public static Component compose(
      Object host, String id, int columns, boolean reorderable, HttpRequest httpRequest) {
    List<Component> items = new ArrayList<>();
    List<MetricCard> pendingMetrics = new ArrayList<>();
    for (Field field : getAllFields(host.getClass())) {
      if (Modifier.isStatic(field.getModifiers())) {
        continue;
      }
      if (!io.mateu.core.domain.FieldAccess.mayRead(host, field, httpRequest)) {
        continue; // drawn as a tile, it is still a field the caller may not read
      }
      field.setAccessible(true);
      Object value;
      try {
        value = field.get(host);
      } catch (IllegalAccessException e) {
        throw new RuntimeException(
            e); // field was just setAccessible(true) → effectively unreachable
      }
      if (value instanceof MetricCard metricCard) {
        pendingMetrics.add(metricCard);
        continue;
      }
      flushMetrics(pendingMetrics, items);
      if (!(value instanceof Component component)) {
        continue;
      }
      Panel panel = MetaAnnotations.find(field, Panel.class);
      if (panel != null) {
        items.add(
            DashboardPanel.builder()
                .id(field.getName())
                .title(!panel.title().isEmpty() ? panel.title() : getLabel(field))
                .subtitle(!panel.subtitle().isEmpty() ? panel.subtitle() : null)
                .colSpan(panel.colSpan())
                .rowSpan(panel.rowSpan())
                .content(component)
                .build());
      } else {
        items.add(component);
      }
    }
    flushMetrics(pendingMetrics, items);
    ArchetypeAdvisor.adviseTimeframes(host.getClass(), allMetrics(items));
    // Consolidated onto the one responsive grid (coherence-plan #9): a fixed column count becomes N
    // fill tracks; 0 lets the renderer auto-fit. The tiles (DashboardPanel) and the Scoreboard band
    // carry their own column span (grid-column) as before, so the grid needs no per-child spans;
    // align-items:stretch keeps the tiles equal-height, matching the former DashboardLayout.
    List<GridTrack> tracks =
        columns > 0 ? Collections.nCopies(columns, GridTrack.fill()) : List.of();
    var grid = new ResponsiveGrid(id, tracks, null, items, null, "align-items: stretch;");
    return reorderable ? grid.asReorderable() : grid;
  }

  private static List<MetricCard> allMetrics(List<Component> items) {
    return items.stream()
        .filter(Scoreboard.class::isInstance)
        .map(Scoreboard.class::cast)
        .flatMap(scoreboard -> scoreboard.metrics().stream())
        .toList();
  }

  private static void flushMetrics(List<MetricCard> pendingMetrics, List<Component> items) {
    if (!pendingMetrics.isEmpty()) {
      items.add(Scoreboard.builder().metrics(List.copyOf(pendingMetrics)).build());
      pendingMetrics.clear();
    }
  }

  private DashboardComposer() {}
}
