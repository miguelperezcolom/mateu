package io.mateu.dtos;

import java.util.Map;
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
    boolean past,
    /* the value in each layer, by layer id; absent for a grid without layers */
    @com.fasterxml.jackson.annotation.JsonInclude(
            com.fasterxml.jackson.annotation.JsonInclude.Include.NON_NULL)
        Map<String, String> values) {

  public MatrixCellDto(String value, String tone, boolean link) {
    this(value, tone, link, null, null, null, false, false, null);
  }

  public MatrixCellDto(
      String value,
      String tone,
      boolean link,
      String mark,
      String icon,
      String tooltip,
      boolean disabled,
      boolean past) {
    this(value, tone, link, mark, icon, tooltip, disabled, past, null);
  }
}
