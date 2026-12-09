package com.example.datacatalog.ui;

import io.mateu.uidl.data.GridTrack;
import io.mateu.uidl.data.ResponsiveGrid;
import io.mateu.uidl.fluent.Component;
import java.util.List;

/**
 * Side-by-side panes as a grid with declared tracks — fixed side panels, a growing main column.
 * (A HorizontalLayout wraps its children to a new line when they do not fit: a wide table would
 * drop below the folder tree.) Below 48rem the panes stack.
 */
final class Columns {

  static Component of(List<GridTrack> tracks, Component... panes) {
    return ResponsiveGrid.builder()
        .columns(tracks)
        .gap("1rem")
        .content(List.of(panes))
        .stackBelow("48rem")
        .style("width: 100%;")
        .build();
  }

  static GridTrack fixed(String length) {
    return GridTrack.fixed(length);
  }

  static GridTrack fill() {
    return GridTrack.fill();
  }

  private Columns() {}
}
