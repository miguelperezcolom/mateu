package io.mateu.core.domain.out.fragmentmapper.mappers;

import io.mateu.dtos.ActionPanelCategoryDto;
import io.mateu.dtos.ActionPanelDto;
import io.mateu.dtos.ActionPanelItemDto;
import io.mateu.dtos.ClientSideComponentDto;
import io.mateu.uidl.data.ActionPanel;
import io.mateu.uidl.data.ActionPanelCategory;
import io.mateu.uidl.data.ActionPanelItem;
import io.mateu.uidl.interfaces.HttpRequest;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

public class ActionPanelMapper {

  private static final String ROW_ACTION_PREFIX = "action-on-row-";

  public static ClientSideComponentDto mapActionPanelToDto(ActionPanel panel) {
    return map(panel, false, null);
  }

  /**
   * A panel an ACTION answered with: it opens at once as a layer (no trigger). Answered by a row
   * action ({@code action-on-row-<method>} with the clicked row), each of its actions runs as a row
   * action of that same row: {@code action-on-row-<actionId>} with the row as {@code _clickedRow}
   * (and the item's own parameters), so the panel needs no per-renderer row plumbing.
   */
  public static ClientSideComponentDto mapOpenedActionPanelToDto(
      ActionPanel panel, HttpRequest httpRequest) {
    return map(panel, true, clickedRowOf(httpRequest));
  }

  /** The row a row action was dispatched with, or null for any other action. */
  @SuppressWarnings("unchecked")
  private static Map<String, Object> clickedRowOf(HttpRequest httpRequest) {
    try {
      var rq = httpRequest != null ? httpRequest.runActionRq() : null;
      if (rq == null
          || rq.actionId() == null
          || !rq.actionId().startsWith(ROW_ACTION_PREFIX)
          || rq.parameters() == null
          || !(rq.parameters().get("_clickedRow") instanceof Map<?, ?> row)) {
        return null;
      }
      return (Map<String, Object>) row;
    } catch (RuntimeException e) {
      return null;
    }
  }

  private static ClientSideComponentDto map(
      ActionPanel panel, boolean overlay, Map<String, Object> row) {
    return new ClientSideComponentDto(
        ActionPanelDto.builder()
            .label(panel.label() != null && !panel.label().isBlank() ? panel.label() : "I want to…")
            .shortcut(panel.shortcut())
            .categories(
                panel.categories() == null
                    ? List.of()
                    : panel.categories().stream().map(c -> category(c, row)).toList())
            .maxPerCategory(panel.maxPerCategory() > 0 ? panel.maxPerCategory() : 10)
            .hideUnpopulatedToggle(panel.hideUnpopulatedToggle())
            .overlay(overlay)
            .build(),
        panel.id(),
        List.of(),
        panel.style(),
        panel.cssClasses(),
        null);
  }

  private static ActionPanelCategoryDto category(
      ActionPanelCategory category, Map<String, Object> row) {
    return new ActionPanelCategoryDto(
        category.title(),
        category.actions() == null
            ? List.of()
            : category.actions().stream().map(i -> item(i, row)).toList());
  }

  private static ActionPanelItemDto item(ActionPanelItem item, Map<String, Object> row) {
    var actionId = item.actionId();
    Map<String, Object> parameters = item.parameters();
    if (row != null && actionId != null && !actionId.isBlank()) {
      if (!actionId.startsWith(ROW_ACTION_PREFIX)) {
        actionId = ROW_ACTION_PREFIX + actionId;
      }
      var bound = new LinkedHashMap<String, Object>();
      if (parameters != null) {
        bound.putAll(parameters);
      }
      bound.put("_clickedRow", row);
      parameters = bound;
    }
    return new ActionPanelItemDto(
        item.label(),
        actionId,
        parameters,
        item.count(),
        item.populated() || (item.count() != null && item.count() > 0),
        item.disabled());
  }
}
