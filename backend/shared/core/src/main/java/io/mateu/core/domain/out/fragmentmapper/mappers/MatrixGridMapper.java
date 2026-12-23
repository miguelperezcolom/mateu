package io.mateu.core.domain.out.fragmentmapper.mappers;

import io.mateu.dtos.ClientSideComponentDto;
import io.mateu.dtos.ConfirmationTextsDto;
import io.mateu.dtos.MatrixCellDto;
import io.mateu.dtos.MatrixColumnDto;
import io.mateu.dtos.MatrixEditorDto;
import io.mateu.dtos.MatrixGridDto;
import io.mateu.dtos.MatrixLayerDto;
import io.mateu.dtos.MatrixLegendItemDto;
import io.mateu.dtos.MatrixRowDto;
import io.mateu.dtos.MatrixSectionDto;
import io.mateu.dtos.MatrixSelectionActionDto;
import io.mateu.dtos.MatrixToneRuleDto;
import io.mateu.uidl.data.MatrixCell;
import io.mateu.uidl.data.MatrixColumn;
import io.mateu.uidl.data.MatrixEditMode;
import io.mateu.uidl.data.MatrixEditor;
import io.mateu.uidl.data.MatrixGrid;
import io.mateu.uidl.data.MatrixLayer;
import io.mateu.uidl.data.MatrixRow;
import io.mateu.uidl.data.MatrixSection;
import io.mateu.uidl.data.MatrixSelectionAction;
import io.mateu.uidl.data.MatrixSelectionMode;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Objects;

public class MatrixGridMapper {

  public static ClientSideComponentDto mapMatrixGridToDto(MatrixGrid grid) {
    var columns = columns(grid.columns());
    var layers = layers(grid.layers());
    var firstLayer = layers.isEmpty() ? null : layers.get(0).id();
    var sections = new ArrayList<MatrixSectionDto>();
    if (grid.sections() != null) {
      for (int i = 0; i < grid.sections().size(); i++) {
        sections.add(section(grid.sections().get(i), i, columns.size(), firstLayer));
      }
    }
    return new ClientSideComponentDto(
        MatrixGridDto.builder()
            .rowHeaderLabel(grid.rowHeaderLabel())
            .columns(columns)
            .sections(sections)
            .cellActionId(grid.cellActionId())
            .editActionId(grid.editActionId())
            // the defaults travel as absent: "absent == default" (none / immediate)
            .selection(
                grid.selection() == null || grid.selection() == MatrixSelectionMode.none
                    ? null
                    : grid.selection().name())
            .selectionActions(
                grid.selectionActions() == null
                    ? List.of()
                    : grid.selectionActions().stream()
                        .filter(Objects::nonNull)
                        .map(MatrixGridMapper::selectionAction)
                        .toList())
            .selectionActionId(blankToNull(grid.selectionActionId()))
            .editMode(
                grid.editMode() == null || grid.editMode() == MatrixEditMode.immediate
                    ? null
                    : grid.editMode().name())
            .toneRules(
                grid.toneRules() == null
                    ? List.of()
                    : grid.toneRules().stream()
                        .filter(r -> r != null && r.when() != null && !r.when().isBlank())
                        .map(r -> new MatrixToneRuleDto(r.when(), r.tone()))
                        .toList())
            .legend(
                grid.legend() == null
                    ? List.of()
                    : grid.legend().stream()
                        .filter(Objects::nonNull)
                        .map(
                            l ->
                                new MatrixLegendItemDto(
                                    l.label(),
                                    l.tone(),
                                    l.kind() == null ? "fill" : l.kind().name()))
                        .toList())
            .rowFilter(grid.rowFilter())
            .attributeColumns(columns(grid.attributeColumns()))
            .addColumnActionId(blankToNull(grid.addColumnActionId()))
            .addColumnLabel(blankToNull(grid.addColumnLabel()))
            .layers(layers)
            .windowActionId(blankToNull(grid.windowActionId()))
            .windowStart(blankToNull(grid.windowStart()))
            .windowLabel(blankToNull(grid.windowLabel()))
            .build(),
        grid.id(),
        List.of(),
        grid.style(),
        grid.cssClasses(),
        null);
  }

  private static String blankToNull(String value) {
    return value == null || value.isBlank() ? null : value;
  }

  /** The layers with an id, in declaration order (a repeated id keeps its first declaration). */
  private static List<MatrixLayerDto> layers(List<MatrixLayer> layers) {
    if (layers == null) {
      return List.of();
    }
    var seen = new java.util.HashSet<String>();
    return layers.stream()
        .filter(l -> l != null && l.id() != null && !l.id().isBlank() && seen.add(l.id()))
        .map(
            l ->
                new MatrixLayerDto(
                    l.id(),
                    l.label() == null || l.label().isBlank() ? l.id() : l.label(),
                    l.editable(),
                    l.hidden(),
                    editor(l.editor())))
        .toList();
  }

  private static String valueOf(MatrixCell cell, String firstLayer) {
    var value = cell.value() == null ? "" : cell.value();
    if (value.isEmpty() && firstLayer != null && cell.values() != null) {
      var first = cell.values().get(firstLayer);
      return first == null ? "" : first;
    }
    return value;
  }

  private static java.util.Map<String, String> values(java.util.Map<String, String> values) {
    if (values == null || values.isEmpty()) {
      return null;
    }
    var out = new LinkedHashMap<String, String>();
    values.forEach(
        (k, v) -> {
          if (k != null && v != null) {
            out.put(k, v);
          }
        });
    return out.isEmpty() ? null : out;
  }

  private static List<MatrixColumnDto> columns(List<MatrixColumn> columns) {
    return columns == null
        ? List.of()
        : columns.stream()
            .filter(Objects::nonNull)
            .map(
                c ->
                    new MatrixColumnDto(
                        c.id(), c.label(), c.group(), c.tone(), c.past(), editor(c.editor())))
            .toList();
  }

  private static MatrixEditorDto editor(MatrixEditor editor) {
    if (editor == null) {
      return null;
    }
    return new MatrixEditorDto(
        editor.type() == null || editor.type().isBlank() ? "text" : editor.type(),
        editor.min(),
        editor.max(),
        editor.step());
  }

  private static MatrixSectionDto section(
      MatrixSection section, int index, int columnCount, String firstLayer) {
    var id = section.id() != null && !section.id().isBlank() ? section.id() : "section" + index;
    var rows =
        section.rows() == null
            ? List.<MatrixRowDto>of()
            : section.rows().stream()
                .filter(Objects::nonNull)
                .map(r -> row(r, columnCount, firstLayer))
                .toList();
    return new MatrixSectionDto(
        id, section.title(), section.collapsed(), rows, blankToNull(section.header()));
  }

  /**
   * One cell per column, always: a short row is padded with blanks, a long one cut. In a layered
   * grid a blank {@code value} takes the first layer's, so a client that knows no layers shows it.
   */
  private static MatrixRowDto row(MatrixRow row, int columnCount, String firstLayer) {
    var cells = new ArrayList<MatrixCellDto>();
    for (int i = 0; i < columnCount; i++) {
      MatrixCell cell = row.cells() != null && i < row.cells().size() ? row.cells().get(i) : null;
      cells.add(
          cell == null
              ? new MatrixCellDto("", null, false)
              : new MatrixCellDto(
                  valueOf(cell, firstLayer),
                  cell.tone(),
                  cell.link(),
                  blankToNull(cell.mark()),
                  blankToNull(cell.icon()),
                  blankToNull(cell.tooltip()),
                  cell.disabled(),
                  cell.past(),
                  values(cell.values())));
    }
    var children =
        row.children() == null
            ? List.<MatrixRowDto>of()
            : row.children().stream()
                .filter(Objects::nonNull)
                .map(c -> row(c, columnCount, firstLayer))
                .toList();
    var attributes = new LinkedHashMap<String, String>();
    if (row.attributes() != null) {
      row.attributes()
          .forEach(
              (k, v) -> {
                if (k != null && v != null) {
                  attributes.put(k, v);
                }
              });
    }
    return new MatrixRowDto(
        row.id(),
        row.label(),
        cells,
        row.editable(),
        row.emphasis(),
        children,
        row.collapsed(),
        editor(row.editor()),
        attributes);
  }

  /** A selection action on the wire: what it does not say travels as absent. */
  private static MatrixSelectionActionDto selectionAction(MatrixSelectionAction a) {
    var confirmation = a.confirmation();
    return new MatrixSelectionActionDto(
        a.actionId(),
        a.label(),
        a.icon(),
        a.parameters() == null || a.parameters().isEmpty() ? null : a.parameters(),
        blankToNull(a.group()),
        confirmation == null
            ? null
            : new ConfirmationTextsDto(
                confirmation.title(),
                confirmation.message(),
                confirmation.confirmationText(),
                confirmation.denialText()));
  }
}
