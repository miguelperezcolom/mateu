package io.mateu.dtos;

import lombok.Builder;

@Builder
public record MatrixCellDto(
    String value,
    String tone,
    boolean link,
    String mark,
    String icon,
    String tooltip,
    boolean disabled,
    boolean past) {

  public MatrixCellDto(String value, String tone, boolean link) {
    this(value, tone, link, null, null, null, false, false);
  }
}
