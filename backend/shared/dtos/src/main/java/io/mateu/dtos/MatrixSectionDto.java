package io.mateu.dtos;

import java.util.List;
import lombok.Builder;

@Builder
public record MatrixSectionDto(
    String id, String title, boolean collapsed, List<MatrixRowDto> rows, String header) {

  public MatrixSectionDto {
    rows = rows != null ? List.copyOf(rows) : List.of();
  }

  public MatrixSectionDto(String id, String title, boolean collapsed, List<MatrixRowDto> rows) {
    this(id, title, collapsed, rows, null);
  }
}
