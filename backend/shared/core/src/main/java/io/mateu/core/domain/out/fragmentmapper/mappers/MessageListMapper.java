package io.mateu.core.domain.out.fragmentmapper.mappers;

import static io.mateu.core.domain.out.fragmentmapper.ComponentToFragmentDtoMapper.mapComponentToDto;

import io.mateu.dtos.ClientSideComponentDto;
import io.mateu.dtos.ComponentDto;
import io.mateu.dtos.MessageListDto;
import io.mateu.dtos.MessageListItemDto;
import io.mateu.uidl.data.MessageList;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.interfaces.HttpRequest;
import java.util.List;
import java.util.function.Function;

public class MessageListMapper {

  public static ClientSideComponentDto mapMessageListToDto(
      MessageList messageList,
      String baseUrl,
      String route,
      String consumedRoute,
      String initiatorComponentId,
      HttpRequest httpRequest) {
    Function<List<? extends Component>, List<ComponentDto>> drawn =
        components ->
            components == null || components.isEmpty()
                ? null
                : components.stream()
                    .map(
                        component ->
                            mapComponentToDto(
                                null,
                                component,
                                baseUrl,
                                route,
                                consumedRoute,
                                initiatorComponentId,
                                httpRequest))
                    .toList();
    return new ClientSideComponentDto(
        new MessageListDto(
            messageList.items() != null
                ? messageList.items().stream()
                    .map(
                        item ->
                            MessageListItemDto.builder()
                                .text(item.text())
                                .userName(item.userName())
                                .time(item.time())
                                .userImg(item.userImg())
                                .userAbbr(item.userAbbr())
                                .userColorIndex(item.userColorIndex())
                                .id(item.id())
                                .mine(item.mine())
                                .content(drawn.apply(item.content()))
                                .actions(drawn.apply(item.actions()))
                                .writing(item.writing())
                                .build())
                    .toList()
                : List.of(),
            MessageInputMapper.metadataOf(messageList.input()),
            messageList.emptyText()),
        messageList.id() != null ? messageList.id() : "messageList",
        List.of(),
        messageList.style(),
        messageList.cssClasses(),
        null);
  }
}
