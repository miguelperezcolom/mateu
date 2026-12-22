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
    // drawn in the page as a link cloud instead of behind a trigger; omitted when false
    @com.fasterxml.jackson.annotation.JsonInclude(
            com.fasterxml.jackson.annotation.JsonInclude.Include.NON_DEFAULT)
        boolean inline,
    // the link cloud's columns (inline only: defaulted to 3 by the mapper); omitted when 0
    @com.fasterxml.jackson.annotation.JsonInclude(
            com.fasterxml.jackson.annotation.JsonInclude.Include.NON_DEFAULT)
        int columns)
    implements ComponentMetadataDto {

  public ActionPanelDto {
    categories = categories != null ? List.copyOf(categories) : List.of();
  }
}
