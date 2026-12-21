package io.mateu.core.domain.out.fragmentmapper.mappers;

import static io.mateu.core.domain.out.fragmentmapper.ComponentToFragmentDtoMapper.mapComponentToDto;

import io.mateu.dtos.ClientSideComponentDto;
import io.mateu.dtos.TabDto;
import io.mateu.uidl.data.Tab;
import io.mateu.uidl.interfaces.HttpRequest;
import java.util.List;

public class TabMapper {

  public static ClientSideComponentDto mapTabToDto(
      Tab tab,
      String baseUrl,
      String route,
      String consumedRoute,
      String initiatorComponentId,
      HttpRequest httpRequest) {
    var metadataDto =
        TabDto.builder()
            .label(tab.label())
            .active(tab.active())
            .shortcut(tab.shortcut() == null || tab.shortcut().isEmpty() ? null : tab.shortcut())
            .routeKey(tab.routeKey() == null || tab.routeKey().isBlank() ? null : tab.routeKey())
            .badge(tab.badge())
            .lazy(tab.lazy())
            .tone(tab.tone())
            .build();
    return new ClientSideComponentDto(
        metadataDto,
        null,
        List.of(
            mapComponentToDto(
                null,
                Children.orEmptySlot(tab.content()),
                baseUrl,
                route,
                consumedRoute,
                initiatorComponentId,
                httpRequest)),
        tab.style(),
        tab.cssClasses(),
        null);
  }
}
