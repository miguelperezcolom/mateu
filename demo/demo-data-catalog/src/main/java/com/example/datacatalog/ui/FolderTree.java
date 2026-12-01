package com.example.datacatalog.ui;

import com.example.datacatalog.Catalog;
import com.example.datacatalog.Catalog.Folder;
import io.mateu.uidl.data.Button;
import io.mateu.uidl.data.ButtonStyle;
import io.mateu.uidl.data.Text;
import io.mateu.uidl.data.TextContainer;
import io.mateu.uidl.data.VerticalLayout;
import io.mateu.uidl.fluent.Component;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/**
 * A folder tree drawn with plain components: one button per folder, indented by depth, the path to
 * the selected folder expanded. A click runs {@code actionId} with {@code folder} = the folder id.
 */
final class FolderTree {

  static Component of(String caption, String rootId, String selected, String actionId) {
    var open = Catalog.path(selected).stream().map(Folder::id).toList();
    var rows = new ArrayList<Component>();
    if (caption != null) {
      rows.add(
          Text.builder()
              .text(caption)
              .container(TextContainer.h4)
              .style("margin: 0 0 .5rem 0;")
              .build());
    }
    rows.add(button(Catalog.folder(rootId).orElseThrow(), 0, true, selected, actionId));
    addLevel(rows, rootId, 0, open, selected, actionId);
    return VerticalLayout.builder()
        .style(
            "flex: 0 0 16rem; min-width: 14rem; gap: 0; padding: .75rem;"
                + " border: 1px solid #d8dde6; border-radius: .25rem;")
        .content(rows)
        .build();
  }

  private static void addLevel(
      List<Component> rows,
      String parentId,
      int depth,
      List<String> open,
      String selected,
      String actionId) {
    for (var child : Catalog.children(parentId)) {
      var expanded = open.contains(child.id());
      rows.add(button(child, depth + 1, expanded, selected, actionId));
      if (expanded) {
        addLevel(rows, child.id(), depth + 1, open, selected, actionId);
      }
    }
  }

  private static Button button(
      Folder f, int depth, boolean expanded, String selected, String actionId) {
    var hasChildren = !Catalog.children(f.id()).isEmpty();
    var marker = hasChildren ? (expanded ? "▾ " : "▸ ") : "   ";
    return Button.builder()
        .id("folder-" + f.id())
        .label(marker + "📁 " + f.name())
        .actionId(actionId)
        .parameters(Map.of("folder", f.id()))
        .buttonStyle(f.id().equals(selected) ? ButtonStyle.secondary : ButtonStyle.tertiary)
        .style(
            "align-self: flex-start; width: fit-content; white-space: nowrap; margin-left: "
                + depth
                + "rem;")
        .build();
  }

  private FolderTree() {}
}
