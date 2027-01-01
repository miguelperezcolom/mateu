package io.mateu.uidl.data;

import java.util.List;
import lombok.Builder;

/**
 * One column of a {@link Kanban} board: a title, an optional accent color, and its cards. {@code
 * limit} is how many cards it should hold (its work-in-progress limit): the header says {@code
 * 3/5}, in a warning color past it. The board tells; refusing the move that goes past it is the
 * action's.
 */
@Builder
public record KanbanColumn(
    String id, String title, String color, List<KanbanCard> cards, Integer limit) {

  public KanbanColumn(String id, String title, String color, List<KanbanCard> cards) {
    this(id, title, color, cards, null);
  }
}
