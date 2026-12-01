package com.example.datacatalog.ui;

import com.example.datacatalog.Catalog;
import com.example.datacatalog.Catalog.Folder;
import io.mateu.uidl.annotations.Action;
import io.mateu.uidl.annotations.Hidden;
import io.mateu.uidl.annotations.Label;
import io.mateu.uidl.annotations.Section;
import io.mateu.uidl.annotations.Title;


import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.interfaces.HttpRequest;
import java.util.List;
import java.util.concurrent.Callable;
import java.util.stream.Collectors;
import io.mateu.uidl.interfaces.SubtitleSupplier;

/**
 * Data Extensions: the folder tree on the left, the selected folder's data extensions on the
 * right. The listing is an independent component ({@link EmbeddedView}) — its search, paging,
 * selection and toolbar act on their own, and picking another folder re-renders it for that folder.
 */

@Title("Data Extensions")
public class DataExtensionsPage implements SubtitleSupplier {

  /** Where we are: the selected folder's path, root first. */
  @Override
  public String subtitle() {
    return Catalog.path(folder).stream().map(Folder::name).collect(Collectors.joining("  ›  "));
  }

  @Hidden String folder = "warehouse";

  @Section(value = " ", frameless = true)
  @Label("")
  Callable<Component> content =
      () ->
          Columns.of(
              List.of(Columns.fixed("17rem"), Columns.fill()),
              FolderTree.of(null, "root", folder, "openFolder"),
              Island.of("/data-extensions/folders/" + folder, FolderContents.class));

  @Action
  Object openFolder(HttpRequest httpRequest) {
    var picked = httpRequest.runActionRq().parameters().get("folder");
    if (picked != null && Catalog.folder(picked.toString()).isPresent()) {
      folder = picked.toString();
    }
    return this;
  }
}
