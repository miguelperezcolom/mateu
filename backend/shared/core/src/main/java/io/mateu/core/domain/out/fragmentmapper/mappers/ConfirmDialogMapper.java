package io.mateu.core.domain.out.fragmentmapper.mappers;

import static io.mateu.core.domain.out.fragmentmapper.ComponentToFragmentDtoMapper.mapComponentToDto;

import io.mateu.dtos.ClientSideComponentDto;
import io.mateu.dtos.ConfirmDialogDto;
import io.mateu.uidl.data.ConfirmDialog;
import io.mateu.uidl.interfaces.HttpRequest;
import java.util.List;

public class ConfirmDialogMapper {

  public static ClientSideComponentDto mapConfirmDialogToDto(
      ConfirmDialog confirmDialog,
      String baseUrl,
      String route,
      String consumedRoute,
      String initiatorComponentId,
      HttpRequest httpRequest) {
    return new ClientSideComponentDto(
        ConfirmDialogDto.builder()
            .confirmActionId(confirmDialog.confirmActionId())
            .canCancel(confirmDialog.canCancel())
            .cancelActionId(confirmDialog.cancelActionId())
            .header(confirmDialog.header())
            .canReject(confirmDialog.canReject())
            .confirmText(confirmTextOf(confirmDialog))
            .rejectActionId(confirmDialog.rejectActionId())
            .openedCondition(
                confirmDialog.openedCondition() != null ? confirmDialog.openedCondition() : "true")
            .rejectText(confirmDialog.rejectText())
            .build(),
        // undeclared overlays shared the id "fieldId", and an Add with the id of an open overlay
        // refreshes it in place: a second overlay REPLACED the first instead of stacking
        WireIds.idOf(confirmDialog, null),
        // the content is optional (a header-only "Sure?"): a null one crashed the action
        confirmDialog.content() == null
            ? List.of()
            : List.of(
                mapComponentToDto(
                    null,
                    confirmDialog.content(),
                    baseUrl,
                    route,
                    consumedRoute,
                    initiatorComponentId,
                    httpRequest)),
        confirmDialog.style(),
        confirmDialog.cssClasses(),
        null);
  }

  /**
   * The confirm button's label: the declared one, else a neutral "OK". It used to default to
   * "Save", which reads wrong on most confirmations ("Delete order?" → Save). "OK" is also what the
   * renderers draw when a dialog arrives with no text.
   */
  static String confirmTextOf(ConfirmDialog confirmDialog) {
    var text = confirmDialog.confirmText();
    return text != null && !text.isBlank() ? text : DEFAULT_CONFIRM_TEXT;
  }

  static final String DEFAULT_CONFIRM_TEXT = "OK";
}
