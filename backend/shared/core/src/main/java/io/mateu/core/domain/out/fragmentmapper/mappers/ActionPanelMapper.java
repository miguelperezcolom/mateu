package io.mateu.core.domain.out.fragmentmapper.mappers;

import io.mateu.dtos.ActionPanelCategoryDto;
import io.mateu.dtos.ActionPanelDto;
import io.mateu.dtos.ActionPanelItemDto;
import io.mateu.dtos.ClientSideComponentDto;
import io.mateu.uidl.data.ActionPanel;
import io.mateu.uidl.data.ActionPanelCategory;
import io.mateu.uidl.data.ActionPanelItem;
import java.util.List;

public class ActionPanelMapper {

  public static ClientSideComponentDto mapActionPanelToDto(ActionPanel panel) {
    return new ClientSideComponentDto(
        ActionPanelDto.builder()
            .label(labelOf(panel))
            .shortcut(panel.inline() ? null : panel.shortcut())
            .categories(
                panel.categories() == null
                    ? List.of()
                    : panel.categories().stream().map(ActionPanelMapper::category).toList())
            .maxPerCategory(panel.maxPerCategory() > 0 ? panel.maxPerCategory() : 10)
            .hideUnpopulatedToggle(panel.hideUnpopulatedToggle())
            .inline(panel.inline())
            .columns(panel.inline() ? (panel.columns() > 0 ? panel.columns() : 3) : 0)
            .build(),
        panel.id(),
        List.of(),
        panel.style(),
        panel.cssClasses(),
        null);
  }

  /** The trigger's label (defaulted); inline, an optional heading (none when blank). */
  private static String labelOf(ActionPanel panel) {
    var blank = panel.label() == null || panel.label().isBlank();
    if (panel.inline()) return blank ? null : panel.label();
    return blank ? "I want to…" : panel.label();
  }

  private static ActionPanelCategoryDto category(ActionPanelCategory category) {
    return new ActionPanelCategoryDto(
        category.title(),
        category.actions() == null
            ? List.of()
            : category.actions().stream().map(ActionPanelMapper::item).toList());
  }

  private static ActionPanelItemDto item(ActionPanelItem item) {
    return new ActionPanelItemDto(
        item.label(),
        item.actionId(),
        item.parameters(),
        item.count(),
        item.populated() || (item.count() != null && item.count() > 0),
        item.disabled());
  }
}
