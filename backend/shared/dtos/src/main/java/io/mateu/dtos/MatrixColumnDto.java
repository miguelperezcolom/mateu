package io.mateu.dtos;

import lombok.Builder;

@Builder
public record MatrixColumnDto(
    String id, String label, String group, String tone, boolean past, MatrixEditorDto editor) {

  public MatrixColumnDto(String id, String label, String group, String tone) {
    this(id, label, group, tone, false, null);
  }
}
