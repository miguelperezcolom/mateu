package io.mateu.core.domain.out.fragmentmapper.mappers;

import io.mateu.dtos.ClientSideComponentDto;
import io.mateu.dtos.MessageInputDto;
import io.mateu.uidl.data.MessageInput;
import java.util.List;

public class MessageInputMapper {

  public static ClientSideComponentDto mapMessageInputToDto(MessageInput messageInput) {
    return new ClientSideComponentDto(
        metadataOf(messageInput),
        messageInput.id() != null ? messageInput.id() : "messageInput",
        List.of(),
        messageInput.style(),
        messageInput.cssClasses(),
        null);
  }

  static MessageInputDto metadataOf(MessageInput messageInput) {
    return messageInput == null
        ? null
        : MessageInputDto.builder()
            .actionId(messageInput.actionId())
            .placeholder(messageInput.placeholder())
            .attachments(messageInput.attachments())
            .busy(messageInput.busy())
            .stopActionId(messageInput.stopActionId())
            .text(messageInput.text())
            .build();
  }
}
