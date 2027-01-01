package io.mateu.dtos;

import java.util.Collections;
import java.util.List;

/** Read-only chat-style message list. */
public record MessageListDto(
    List<MessageListItemDto> items,
    /**
     * With it the list is a whole conversation: it scrolls inside, with the input at the bottom.
     */
    @com.fasterxml.jackson.annotation.JsonInclude(
            com.fasterxml.jackson.annotation.JsonInclude.Include.NON_NULL)
        MessageInputDto input,
    @com.fasterxml.jackson.annotation.JsonInclude(
            com.fasterxml.jackson.annotation.JsonInclude.Include.NON_NULL)
        String emptyText)
    implements ComponentMetadataDto {

  public MessageListDto {
    items = Collections.unmodifiableList(items != null ? items : Collections.emptyList());
  }

  @Override
  public List<MessageListItemDto> items() {
    return Collections.unmodifiableList(items);
  }
}
