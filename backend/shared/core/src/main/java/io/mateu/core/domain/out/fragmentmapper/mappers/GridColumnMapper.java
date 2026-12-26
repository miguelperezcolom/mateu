package io.mateu.core.domain.out.fragmentmapper.mappers;

import io.mateu.dtos.ClientSideComponentDto;
import io.mateu.dtos.DataPageDto;
import io.mateu.dtos.GridColumnDto;
import io.mateu.uidl.data.ColumnAlignment;
import io.mateu.uidl.data.FieldDataType;
import io.mateu.uidl.data.FieldStereotype;
import io.mateu.uidl.data.Grid;
import io.mateu.uidl.data.GridColumn;
import io.mateu.uidl.interfaces.HttpRequest;
import java.util.List;

public class GridColumnMapper {

  public static ClientSideComponentDto mapGridColumnToDto(
      GridColumn gridColumn, String baseUrl, String route, HttpRequest httpRequest) {
    return new ClientSideComponentDto(
        GridColumnDto.builder()
            .align(getAlignment(gridColumn))
            .dataType(gridColumn.dataType().name())
            .stereotype(gridColumn.stereotype().name())
            .autoWidth(gridColumn.autoWidth() || gridColumn.width() == null)
            .cssClasses(gridColumn.cssClasses())
            .filterable(gridColumn.filterable() && gridColumn.load() == null)
            .flexGrow(gridColumn.flexGrow())
            .frozen(gridColumn.frozen())
            .frozenToEnd(gridColumn.frozenToEnd())
            .id(gridColumn.id())
            .label(gridColumn.label())
            .resizable(gridColumn.resizable())
            // what loads after the rows is not theirs to sort, filter or total by
            .sortable(gridColumn.sortable() && gridColumn.load() == null)
            .sortingProperty(gridColumn.sortingProperty())
            .width(getWidth(gridColumn))
            .tooltipPath(gridColumn.tooltipPath())
            .actionId(gridColumn.actionId())
            .text(gridColumn.text())
            .captionPath(gridColumn.captionPath())
            .leadingPath(gridColumn.leadingPath())
            .style(gridColumn.style())
            .priority(gridColumn.priority() != Integer.MAX_VALUE ? gridColumn.priority() : null)
            .identifier(gridColumn.identifier())
            .editable(gridColumn.editable())
            .editorType(gridColumn.editorType())
            .editorOptions(
                gridColumn.editorOptions() == null
                    ? null
                    : gridColumn.editorOptions().stream()
                        .map(
                            o ->
                                new io.mateu.dtos.OptionDto(
                                    DataMapper.readableValue(o.value(), httpRequest),
                                    o.label(),
                                    o.description(),
                                    o.image(),
                                    o.imageStyle(),
                                    o.icon()))
                        .toList())
            .weight(gridColumn.weight())
            .aggregate(gridColumn.load() == null ? gridColumn.aggregate() : null)
            .load(Loads.toDto(gridColumn.load(), true, gridColumn.id(), httpRequest))
            // only lines > 1 travel: a listing without @Line keeps the wire it had
            .line(gridColumn.line() > 1 ? gridColumn.line() : null)
            .tones(
                gridColumn.tones() == null || gridColumn.tones().isEmpty()
                    ? null
                    : gridColumn.tones())
            .valueLabels(
                gridColumn.valueLabels() == null || gridColumn.valueLabels().isEmpty()
                    ? null
                    : gridColumn.valueLabels())
            .icons(
                gridColumn.icons() == null || gridColumn.icons().isEmpty()
                    ? null
                    : mapIcons(gridColumn.icons()))
            .toneWhen(mapToneRules(gridColumn.toneWhen()))
            .labelPath(gridColumn.labelPath())
            .build(),
        gridColumn.id(),
        List.of(),
        gridColumn.style(),
        gridColumn.cssClasses(),
        null);
  }

  private static String getWidth(GridColumn gridColumn) {
    if (gridColumn.width() != null) {
      return gridColumn.width();
    }
    return null;
  }

  private static String getAlignment(GridColumn gridColumn) {
    if (gridColumn.align() != null) {
      return gridColumn.align().name();
    }
    if (List.of(FieldDataType.integer, FieldDataType.number, FieldDataType.money)
        .contains(gridColumn.dataType())) {
      return ColumnAlignment.end.name();
    }
    // A column flagged as money via @Stereotype(money) keeps dataType=string but is
    // formatted as currency, so it should be right-aligned like other numeric columns.
    if (gridColumn.stereotype() == FieldStereotype.money) {
      return ColumnAlignment.end.name();
    }
    if (List.of(FieldDataType.bool).contains(gridColumn.dataType())) {
      return ColumnAlignment.center.name();
    }
    return null;
  }

  private static DataPageDto gatePage(Grid grid, io.mateu.uidl.interfaces.HttpRequest httpRequest) {
    if (grid == null) {
      return null;
    }
    if (grid.page() == null) {
      return null;
    }
    return new DataPageDto(
        (java.util.List<?>) DataMapper.readableValue(grid.page().content(), httpRequest),
        grid.page().totalElements());
  }

  private static java.util.Map<String, io.mateu.dtos.IconSpecDto> mapIcons(
      java.util.Map<String, io.mateu.uidl.data.IconSpec> icons) {
    var mapped = new java.util.LinkedHashMap<String, io.mateu.dtos.IconSpecDto>();
    icons.forEach(
        (value, spec) ->
            mapped.put(
                value,
                new io.mateu.dtos.IconSpecDto(
                    spec.icon(), blankToNull(spec.tone()), blankToNull(spec.label()))));
    return mapped;
  }

  /** Tone rules on the wire: null when there are none, blank tones/expressions dropped. */
  public static List<io.mateu.dtos.ToneRuleDto> mapToneRules(
      List<io.mateu.uidl.data.ToneRule> rules) {
    if (rules == null || rules.isEmpty()) return null;
    var mapped =
        rules.stream()
            .filter(
                rule ->
                    rule != null
                        && blankToNull(rule.expression()) != null
                        && blankToNull(rule.tone()) != null)
            .map(
                rule -> new io.mateu.dtos.ToneRuleDto(rule.expression().trim(), rule.tone().trim()))
            .toList();
    return mapped.isEmpty() ? null : mapped;
  }

  private static String blankToNull(String s) {
    return s == null || s.isBlank() ? null : s.trim();
  }
}
