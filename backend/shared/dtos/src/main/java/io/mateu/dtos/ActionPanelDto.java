package io.mateu.dtos;

import java.util.List;
import lombok.Builder;

@Builder
public record ActionPanelDto(
    String label,
    String shortcut,
    List<ActionPanelCategoryDto> categories,
    int maxPerCategory,
    boolean hideUnpopulatedToggle,
    /**
     * The panel IS the open layer: an action answered with it (a row's "Actions…"), so it opens at
     * once, without its trigger button, and closing it removes it.
     */
    boolean overlay)
    implements ComponentMetadataDto {

  public ActionPanelDto {
    categories = categories != null ? List.copyOf(categories) : List.of();
  }
}
