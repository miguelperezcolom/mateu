package com.example.datacatalog.ui;

import com.example.datacatalog.Catalog;
import io.mateu.uidl.annotations.Button;
import io.mateu.uidl.annotations.Hidden;
import io.mateu.uidl.annotations.Label;
import io.mateu.uidl.annotations.TreeSelect;
import io.mateu.uidl.data.Message;
import io.mateu.uidl.data.Option;
import io.mateu.uidl.data.UICommand;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.OptionsSupplier;
import jakarta.validation.constraints.NotEmpty;
import java.util.Arrays;
import java.util.List;

/** The Move dialog: pick the target folder in a tree; the listing refreshes when it closes. */
@io.mateu.uidl.annotations.Title("Choose the target folder")
public class MoveForm implements OptionsSupplier {

  /**
   * The demo's own event: the folder listing searches again and the record page re-reads itself
   * (it used to borrow the crud's internal drawer-save event, which is not the listing's to rely on).
   */
  static final String MOVED = "data-extensions-changed";

  @Hidden String ids;

  @TreeSelect
  @Label("Target folder")
  @NotEmpty
  String target;

  public MoveForm() {}

  MoveForm(List<String> ids) {
    this.ids = String.join(",", ids);
  }

  @Override
  public List<Option> options(String fieldName, HttpRequest httpRequest) {
    return List.of(node("root"));
  }

  private Option node(String folderId) {
    var f = Catalog.folder(folderId).orElseThrow();
    var children = Catalog.children(folderId).stream().map(c -> node(c.id())).toList();
    return Option.builder().value(f.id()).label(f.name()).children(children).build();
  }

  @Button
  Object move() {
    var selected = Arrays.stream(ids.split(",")).filter(s -> !s.isBlank()).toList();
    Catalog.move(selected, target);
    var to = Catalog.folder(target).map(Catalog.Folder::name).orElse(target);
    return List.of(
        new Message(selected.size() + " data extension(s) moved to " + to),
        UICommand.closeModal(MOVED));
  }
}
