package io.mateu.dtos;

import java.util.List;
import lombok.Builder;

@Builder
public record MatrixGridDto(
    String rowHeaderLabel,
    List<MatrixColumnDto> columns,
    List<MatrixSectionDto> sections,
    String cellActionId,
    String editActionId,
    String selection,
    List<MatrixSelectionActionDto> selectionActions,
    String selectionActionId,
    String editMode,
    List<MatrixToneRuleDto> toneRules,
    List<MatrixLegendItemDto> legend,
    boolean rowFilter,
    List<MatrixColumnDto> attributeColumns,
    String addColumnActionId,
    String addColumnLabel)
    implements ComponentMetadataDto {

  public MatrixGridDto {
    columns = columns != null ? List.copyOf(columns) : List.of();
    sections = sections != null ? List.copyOf(sections) : List.of();
    selectionActions = selectionActions != null ? List.copyOf(selectionActions) : List.of();
    toneRules = toneRules != null ? List.copyOf(toneRules) : List.of();
    legend = legend != null ? List.copyOf(legend) : List.of();
    attributeColumns = attributeColumns != null ? List.copyOf(attributeColumns) : List.of();
  }

  public MatrixGridDto(
      String rowHeaderLabel,
      List<MatrixColumnDto> columns,
      List<MatrixSectionDto> sections,
      String cellActionId,
      String editActionId) {
    this(
        rowHeaderLabel,
        columns,
        sections,
        cellActionId,
        editActionId,
        null,
        null,
        null,
        null,
        null,
        null,
        false,
        null,
        null,
        null);
  }
}
