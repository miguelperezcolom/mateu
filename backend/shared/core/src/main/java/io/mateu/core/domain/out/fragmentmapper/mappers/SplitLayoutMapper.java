package io.mateu.core.domain.out.fragmentmapper.mappers;

import static io.mateu.core.domain.out.fragmentmapper.ComponentToFragmentDtoMapper.mapComponentToDto;

import io.mateu.dtos.ClientSideComponentDto;
import io.mateu.dtos.OrientationDto;
import io.mateu.dtos.SplitLayoutDto;
import io.mateu.dtos.SplitLayoutVariantDto;
import io.mateu.uidl.data.SplitLayout;
import io.mateu.uidl.interfaces.HttpRequest;
import java.util.List;

public class SplitLayoutMapper {

  public static ClientSideComponentDto mapSplitLayoutToDto(
      SplitLayout splitLayout,
      String baseUrl,
      String route,
      String consumedRoute,
      String initiatorComponentId,
      HttpRequest httpRequest) {
    var metadataDto =
        SplitLayoutDto.builder()
            .orientation(
                splitLayout.orientation() != null
                    ? OrientationDto.valueOf(splitLayout.orientation().name())
                    : null)
            .variant(
                splitLayout.variant() != null
                    ? SplitLayoutVariantDto.valueOf(splitLayout.variant().name())
                    : null)
            .fullWidth(splitLayout.fullWidth())
            .masterWidth(splitLayout.masterWidth())
            .masterLabel(splitLayout.masterLabel())
            .build();
    return new ClientSideComponentDto(
        metadataDto,
        splitLayout.id(),
        List.of(
            mapComponentToDto(
                null,
                Children.orEmptySlot(splitLayout.master()),
                baseUrl,
                route,
                consumedRoute,
                initiatorComponentId,
                httpRequest),
            mapComponentToDto(
                null,
                Children.orEmptySlot(splitLayout.detail()),
                baseUrl,
                route,
                consumedRoute,
                initiatorComponentId,
                httpRequest)),
        splitLayout.style(),
        splitLayout.cssClasses(),
        null);
  }
}
