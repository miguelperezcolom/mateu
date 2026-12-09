package io.mateu.dtos;

import java.util.List;
import java.util.Map;
import lombok.Builder;

@Builder
public record MatrixRowDto(
    String id,
    String label,
    List<MatrixCellDto> cells,
    boolean editable,
    boolean emphasis,
    List<MatrixRowDto> children,
    boolean collapsed,
    MatrixEditorDto editor,
    Map<String, String> attributes) {

  public MatrixRowDto {
    cells = cells != null ? List.copyOf(cells) : List.of();
    children = children != null ? List.copyOf(children) : List.of();
    attributes =
        attributes != null
            ? java.util.Collections.unmodifiableMap(new java.util.LinkedHashMap<>(attributes))
            : Map.of();
  }

  public MatrixRowDto(
      String id, String label, List<MatrixCellDto> cells, boolean editable, boolean emphasis) {
    this(id, label, cells, editable, emphasis, null, false, null, null);
  }
}
