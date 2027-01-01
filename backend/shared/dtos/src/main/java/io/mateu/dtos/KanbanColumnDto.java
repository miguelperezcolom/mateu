package io.mateu.dtos;

import java.util.Collections;
import java.util.List;
import lombok.Builder;

@Builder
public record KanbanColumnDto(
    String id,
    String title,
    String color,
    List<KanbanCardDto> cards,
    /** How many cards the column should hold: shown beside how many it has. */
    @com.fasterxml.jackson.annotation.JsonInclude(
            com.fasterxml.jackson.annotation.JsonInclude.Include.NON_NULL)
        Integer limit) {

  public KanbanColumnDto {
    cards = Collections.unmodifiableList(cards != null ? cards : Collections.emptyList());
  }

  @Override
  public List<KanbanCardDto> cards() {
    return Collections.unmodifiableList(cards);
  }
}
