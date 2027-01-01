package io.mateu.core.domain.out.fragmentmapper.mappers;

import static io.mateu.core.domain.out.fragmentmapper.ComponentToFragmentDtoMapper.mapComponentToDto;

import io.mateu.core.domain.out.componentmapper.RowEditing;
import io.mateu.core.infra.JsonSerializer;
import io.mateu.dtos.*;
import io.mateu.uidl.data.FormField;
import io.mateu.uidl.data.NavLink;
import io.mateu.uidl.data.RemoteCoordinates;
import io.mateu.uidl.interfaces.HttpRequest;
import java.util.List;

public class FieldMapper {

  /**
   * The field's autocomplete token (WCAG 1.3.5): the declared one; else {@code email} for an email
   * field — the only purpose Mateu can tell from the field itself. Blank means undeclared.
   */
  static String autocompleteOf(FormField formField) {
    if (formField.autocomplete() != null && !formField.autocomplete().isBlank()) {
      return formField.autocomplete().trim();
    }
    if (formField.stereotype() == io.mateu.uidl.data.FieldStereotype.email
        && !isReadOnly(formField)) {
      return "email";
    }
    return null;
  }

  private static boolean isReadOnly(FormField formField) {
    return formField.readOnly()
        || io.mateu.core.domain.out.fragmentmapper.ComponentToFragmentDtoMapper.drawnReadOnly();
  }

  public static ClientSideComponentDto mapFormFieldToDto(
      FormField formField,
      String baseUrl,
      String route,
      String consumedRoute,
      String initiatorComponentId,
      HttpRequest httpRequest) {
    return new ClientSideComponentDto(
        FormFieldDto.builder()
            .fieldId(formField.id())
            .label(formField.label())
            .dataType(formField.dataType() != null ? formField.dataType().toString() : null)
            .stereotype(formField.stereotype() != null ? formField.stereotype().toString() : null)
            .placeholder(formField.placeholder())
            .description(formField.description())
            .cssClasses(formField.cssClasses())
            .colspan(formField.colspan() > 0 ? formField.colspan() : 1)
            .options(formField.options().stream().map(o -> mapOption(o, httpRequest)).toList())
            .treeLeavesOnly(formField.treeLeavesOnly())
            .allowCustomValue(formField.allowCustomValue())
            .rowsNotCreatable(formField.rowsNotCreatable())
            .rowsNotDeletable(formField.rowsNotDeletable())
            .remoteCoordinates(mapRemoteCoordinates(formField.remoteCoordinates()))
            .optionsSource(mapRestDataSource(formField.optionsSource()))
            .initialValue(DataMapper.readableValue(formField.initialValue(), httpRequest))
            .readOnly(isReadOnly(formField))
            .required(formField.required())
            .autofocus(formField.autofocus())
            .formPosition(
                formField.formPosition() != null
                    ? FormPositionDto.valueOf(formField.formPosition().name())
                    : null)
            .formStyle(formField.formStyle())
            .formTheme(formField.formTheme())
            .formColumns(formField.formColumns())
            .sliderMin(formField.sliderMin())
            .sliderMax(formField.sliderMax())
            .stepButtonsVisible(formField.stepButtonsVisible())
            .step(formField.step())
            .style(formField.style())
            .itemIdPath(formField.itemIdPath())
            .columns(
                formField.columns().stream()
                    .map(
                        column ->
                            mapComponentToDto(
                                null,
                                Loads.notInAGridField(column, formField.id()),
                                baseUrl,
                                route,
                                consumedRoute,
                                initiatorComponentId,
                                httpRequest))
                    .toList())
            .onItemSelectionActionId(formField.onItemSelectionActionId())
            .rowSelectionShortcut(formField.rowSelectionShortcut())
            .inlineEditing(formField.inlineEditing())
            .attributes(mapAttributes(formField, httpRequest))
            .detailPath(formField.detailPath())
            .useButtonForDetail(formField.useButtonForDetail())
            .minHeightWhenDetailVisible(formField.minHeightWhenDetailVisible())
            .optionsColumns(formField.optionsColumns())
            .multiline(formField.multiline())
            .propertyRow(formField.propertyRow())
            .link(mapLink(formField.link()))
            .autocomplete(autocompleteOf(formField))
            .fieldActions(mapFieldActions(formField))
            .propertyCell(formField.propertyCell())
            .bulkActions(
                formField.bulkActions() == null || formField.bulkActions().isEmpty()
                    ? null
                    : formField.bulkActions().stream()
                        .map(FormMapper::mapToButtonDto)
                        .filter(java.util.Objects::nonNull)
                        .toList())
            .tones(
                formField.tones() == null || formField.tones().isEmpty() ? null : formField.tones())
            .build(),
        formField.id(),
        List.of(),
        formField.style(),
        formField.cssClasses(),
        null);
  }

  private static List<PairDto> mapAttributes(FormField formField, HttpRequest httpRequest) {
    // an editable upload field gets its upload ticket here (annotated, fluent and YAML alike)
    var attributes = io.mateu.core.infra.uploads.UploadAttributes.of(formField, httpRequest);
    // a multilingual field gets its languages (and its translate action) here, for this caller
    attributes =
        io.mateu.core.infra.multilingual.MultilingualAttributes.of(
            formField, attributes, httpRequest);
    if (attributes != null) {
      return attributes.entrySet().stream()
          .map(
              e ->
                  new PairDto(
                      e.getKey(),
                      // the cells' constraints are data, not text (GridColumnBuilder)
                      RowEditing.VALIDATIONS_ATTRIBUTE.equals(e.getKey())
                          ? JsonSerializer.fromJson(e.getValue()).get("rows")
                          : e.getValue()))
          .toList();
    }
    return null;
  }

  private static List<FieldActionDto> mapFieldActions(FormField formField) {
    if (formField.fieldActions() == null || formField.fieldActions().isEmpty()) {
      return null;
    }
    return formField.fieldActions().stream()
        .map(a -> new FieldActionDto(a.actionId(), a.label(), a.icon()))
        .toList();
  }

  private static NavLinkDto mapLink(NavLink link) {
    if (link == null) {
      return null;
    }
    return new NavLinkDto(link.href(), link.icon(), link.title(), link.target());
  }

  /**
   * The one mapping of a REST descriptor onto the wire, shared by every surface that carries one (a
   * field's options, a listing's rows, an action's call) — they used to hold a copy each, which is
   * how a new field gets added to two of the three.
   */
  static RestDataSourceDto mapRestDataSource(io.mateu.uidl.data.RestDataSource source) {
    if (source == null) {
      return null;
    }
    // a proxied source's headers and body template stay on the server, which makes that call from
    // its own catalogue: they are where an API key gets written, and the browser never needs them
    source = source.forTheClient();
    return new RestDataSourceDto(
        source.ref(),
        source.url(),
        source.method(),
        source.headers(),
        source.body(),
        source.itemsPath(),
        source.valuePath(),
        source.labelPath(),
        source.proxy(),
        source.sample());
  }

  static RemoteCoordinatesDto mapRemoteCoordinates(RemoteCoordinates remoteCoordinates) {
    if (remoteCoordinates == null) {
      return null;
    }
    return new RemoteCoordinatesDto(
        remoteCoordinates.baseUrl(),
        remoteCoordinates.route(),
        remoteCoordinates.consumedRoute(),
        remoteCoordinates.action(),
        remoteCoordinates.params());
  }

  /** Maps an option INCLUDING its children, so hierarchical option sets (tree selects) survive. */
  public static OptionDto mapOption(io.mateu.uidl.data.Option option, HttpRequest httpRequest) {
    return new OptionDto(
        DataMapper.readableValue(option.value(), httpRequest),
        option.label(),
        option.description(),
        option.image(),
        option.imageStyle(),
        option.icon(),
        option.children().stream().map(one -> mapOption(one, httpRequest)).toList());
  }
}
