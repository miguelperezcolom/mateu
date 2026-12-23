package io.mateu.core.domain.out.fragmentmapper.mappers;

import static io.mateu.core.domain.out.fragmentmapper.ComponentToFragmentDtoMapper.mapComponentToDto;
import static io.mateu.core.domain.out.fragmentmapper.ComponentToFragmentDtoMapper.overlayContent;

import io.mateu.dtos.ClientSideComponentDto;
import io.mateu.dtos.DialogDto;
import io.mateu.uidl.data.Dialog;
import io.mateu.uidl.interfaces.HttpRequest;
import java.util.List;

public class DialogMapper {

  public static ClientSideComponentDto mapDialogToDto(
      Dialog dialog,
      String baseUrl,
      String route,
      String consumedRoute,
      String initiatorComponentId,
      HttpRequest httpRequest) {
    return new ClientSideComponentDto(
        DialogDto.builder()
            .id(dialog.id())
            .initialData(DataMapper.readableValue(dialog.initialData(), httpRequest))
            .boundStatePath(BoundOverlays.boundStatePath(dialog.bind(), httpRequest))
            .left(dialog.left())
            .top(dialog.top())
            .content(
                mapComponentToDto(
                    null,
                    overlayContent(dialog.content()),
                    baseUrl,
                    route,
                    consumedRoute,
                    initiatorComponentId,
                    httpRequest))
            .draggable(dialog.draggable())
            .footer(
                mapComponentToDto(
                    null,
                    dialog.bind() != null && !dialog.bind().isBlank()
                        ? BoundOverlays.footer(dialog.footer(), httpRequest)
                        : dialog.footer(),
                    baseUrl,
                    route,
                    consumedRoute,
                    initiatorComponentId,
                    httpRequest))
            .header(
                mapComponentToDto(
                    null,
                    dialog.header(),
                    baseUrl,
                    route,
                    consumedRoute,
                    initiatorComponentId,
                    httpRequest))
            .headerTitle(dialog.headerTitle())
            .height(dialog.height())
            .modeless(dialog.modeless())
            .noPadding(dialog.noPadding())
            .resizable(dialog.resizable())
            .width(dialog.width())
            .closeButtonOnHeader(dialog.closeButtonOnHeader())
            .build(),
        // the declared id is the overlay's identity on the client: a renderer re-sent an open
        // overlay with the same id refreshes it in place instead of stacking a second one. An
        // undeclared one had the shared "fieldId": a second dialog (a modal over a modeless one)
        // REPLACED the first, and its Close then closed nothing. Now its own, from its definition.
        WireIds.idOf(dialog, dialog.id()),
        List.of(),
        dialog.style(),
        dialog.cssClasses(),
        null);
  }
}
