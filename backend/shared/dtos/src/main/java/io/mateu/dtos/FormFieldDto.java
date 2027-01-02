package io.mateu.dtos;

import java.util.Collections;
import java.util.List;
import lombok.Builder;

/**
 * A field in a form
 *
 * @param fieldId Field targetId
 * @param dataType Field data dataType
 * @param stereotype Field stereotype (how it is painted)
 * @param observed If a change must trigger a rules reevaluation
 * @param autofocus Set to true if you want it to be focused when rendered
 * @param label The label/label for this field
 * @param placeholder A placeholder for this field
 * @param cssClasses Css cssClasses to be applied to this field
 * @param description A help text to be used as tooltip
 * @param badges Badges which must appear close to this field
 * @param attributes Some generic attributes
 * @param colspan Colspan for this field
 * @param link Navigation link rendered as an icon at the right side of this field
 * @param autocomplete The HTML autocomplete token naming the input's purpose (WCAG 1.3.5), e.g.
 *     {@code email}, {@code given-name}; null when undeclared
 * @param fieldActions The field's own actions (buttons drawn with it); null when it has none
 * @param propertyCell A dense header's cell: read-only, label above the plain-text value
 * @param bulkActions A grid field's bulk bar: the actions on its selected rows, drawn above the
 *     grid while rows are selected; null when it has none
 * @param tones A status field's tones: value → success | warning | danger | info | neutral, what
 *     its badge is painted in; absent when it declares none
 */
@Builder
public record FormFieldDto(
    String fieldId,
    String dataType,
    String stereotype,
    boolean observed,
    boolean autofocus,
    String label,
    String placeholder,
    String cssClasses,
    String description,
    List<BadgeDto> badges,
    List<PairDto> attributes,
    int colspan,
    boolean rightAligned,
    boolean bold,
    List<OptionDto> options,
    RemoteCoordinatesDto remoteCoordinates,
    RestDataSourceDto optionsSource,
    Object initialValue,
    boolean readOnly,
    boolean required,
    String style,
    List<ComponentDto> columns,
    boolean inlineEditing,
    String onItemSelectionActionId,
    String rowSelectionShortcut,
    FormPositionDto formPosition,
    String formStyle,
    String formTheme,
    int formColumns,
    int sliderMin,
    int sliderMax,
    boolean stepButtonsVisible,
    double step,
    String itemIdPath,
    String detailPath,
    boolean useButtonForDetail,
    String minHeightWhenDetailVisible,
    int optionsColumns,
    boolean mainFilter,
    boolean treeLeavesOnly,
    boolean multiline,
    boolean propertyRow,
    NavLinkDto link,
    String autocomplete,
    List<FieldActionDto> fieldActions,
    @com.fasterxml.jackson.annotation.JsonInclude(
            com.fasterxml.jackson.annotation.JsonInclude.Include.NON_DEFAULT)
        boolean propertyCell,
    @com.fasterxml.jackson.annotation.JsonInclude(
            com.fasterxml.jackson.annotation.JsonInclude.Include.NON_NULL)
        List<ButtonDto> bulkActions,
    @com.fasterxml.jackson.annotation.JsonInclude(
            com.fasterxml.jackson.annotation.JsonInclude.Include.NON_DEFAULT)
        boolean foldsToChip,
    @com.fasterxml.jackson.annotation.JsonInclude(
            com.fasterxml.jackson.annotation.JsonInclude.Include.NON_EMPTY)
        java.util.Map<String, String> tones,
    @com.fasterxml.jackson.annotation.JsonInclude(
            com.fasterxml.jackson.annotation.JsonInclude.Include.NON_DEFAULT)
        boolean allowCustomValue,
    @com.fasterxml.jackson.annotation.JsonInclude(
            com.fasterxml.jackson.annotation.JsonInclude.Include.NON_DEFAULT)
        boolean rowsNotCreatable,
    @com.fasterxml.jackson.annotation.JsonInclude(
            com.fasterxml.jackson.annotation.JsonInclude.Include.NON_DEFAULT)
        boolean rowsNotDeletable)
    implements ComponentMetadataDto {

  public FormFieldDto {
    badges =
        Collections.unmodifiableList(badges != null ? badges : Collections.<BadgeDto>emptyList());
    attributes =
        Collections.unmodifiableList(
            attributes != null ? attributes : Collections.<PairDto>emptyList());
    options =
        Collections.unmodifiableList(
            options != null ? options : Collections.<OptionDto>emptyList());
  }

  @Override
  public List<BadgeDto> badges() {
    return Collections.unmodifiableList(badges);
  }

  @Override
  public List<PairDto> attributes() {
    return Collections.unmodifiableList(attributes);
  }

  @Override
  public List<OptionDto> options() {
    return Collections.unmodifiableList(options);
  }
}
