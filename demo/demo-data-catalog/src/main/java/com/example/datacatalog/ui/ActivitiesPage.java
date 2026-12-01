package com.example.datacatalog.ui;

import com.example.datacatalog.Catalog;
import io.mateu.uidl.annotations.Action;
import io.mateu.uidl.annotations.Hidden;
import io.mateu.uidl.annotations.Label;
import io.mateu.uidl.annotations.Section;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.annotations.Toolbar;
import io.mateu.uidl.data.Message;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.interfaces.HttpRequest;
import java.util.List;
import java.util.concurrent.Callable;

/** Activities: activity types and their folders on the left, the folder's activities on the right. */
@Title("Activities")
public class ActivitiesPage {

  @Hidden String folder = "q-campaigns";

  @Section(value = " ", frameless = true)
  @Label("")
  Callable<Component> content =
      () ->
          Columns.of(
              List.of(Columns.fixed("17rem"), Columns.fill()),
              FolderTree.of(null, "act-root", folder, "openFolder"),
              Island.of("/activities/folders/" + folder, ActivityList.class));

  @Action
  Object openFolder(HttpRequest httpRequest) {
    var picked = httpRequest.runActionRq().parameters().get("folder");
    if (picked != null && Catalog.folder(picked.toString()).isPresent()) {
      folder = picked.toString();
    }
    return this;
  }

  @Toolbar
  @Label("Create Activity")
  Object createActivity() {
    return new Message("Creating activities is not part of this demo");
  }
}
