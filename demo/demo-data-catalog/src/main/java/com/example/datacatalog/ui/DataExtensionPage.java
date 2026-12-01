package com.example.datacatalog.ui;

import com.example.datacatalog.Catalog;
import com.example.datacatalog.Catalog.DataExtension;
import io.mateu.uidl.annotations.Action;
import io.mateu.uidl.annotations.Hidden;
import io.mateu.uidl.annotations.Label;
import io.mateu.uidl.annotations.Section;
import io.mateu.uidl.annotations.SubscribeTo;
import io.mateu.uidl.annotations.Toolbar;
import io.mateu.uidl.data.Breadcrumb;
import io.mateu.uidl.data.Button;
import io.mateu.uidl.data.ButtonStyle;
import io.mateu.uidl.data.Card;
import io.mateu.uidl.data.Dialog;
import io.mateu.uidl.data.Drawer;
import io.mateu.uidl.data.EmbeddedView;
import io.mateu.uidl.data.HorizontalLayout;
import io.mateu.uidl.data.Message;
import io.mateu.uidl.data.Separator;
import io.mateu.uidl.data.Tab;
import io.mateu.uidl.data.TabLayout;
import io.mateu.uidl.data.Text;
import io.mateu.uidl.data.TextContainer;
import io.mateu.uidl.data.TextSize;
import io.mateu.uidl.data.VerticalLayout;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.interfaces.BreadcrumbsSupplier;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.TitleSupplier;
import java.net.URI;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.Callable;

/**
 * One data extension: Properties (its settings on the left; record count and attributes on the
 * right) and Records. The attributes and the records are islands — each searches, pages, creates
 * and deletes on its own.
 */
// the Move dialog and the settings drawer close with this event: re-read the record
@SubscribeTo(event = MoveForm.MOVED, action = "reload")
public class DataExtensionPage implements TitleSupplier, BreadcrumbsSupplier {

  static final DateTimeFormatter WHEN =
      DateTimeFormatter.ofPattern("MM/dd/yyyy, h:mm a", Locale.ENGLISH);

  @Hidden String id;

  /** The record id comes on the route ({@code …/de/<id>}). */
  String id(HttpRequest httpRequest) {
    if (httpRequest != null && httpRequest.runActionRq() != null) {
      var route = httpRequest.runActionRq().route();
      var marker = "/de/";
      if (route != null && route.contains(marker)) {
        var v = route.substring(route.indexOf(marker) + marker.length()).split("[/?]")[0];
        if (!v.isBlank()) {
          id = v;
        }
      }
    }
    return id;
  }

  DataExtension record() {
    return Catalog.extension(id).orElseThrow(() -> new IllegalStateException("No such data extension"));
  }

  @Override
  public String title() {
    return id == null ? "Data extension" : record().name();
  }

  @Override
  public List<Breadcrumb> breadcrumbs(HttpRequest httpRequest) {
    id(httpRequest);
    var crumbs = new ArrayList<Breadcrumb>();
    for (var f : Catalog.path(record().folderId())) {
      crumbs.add(new Breadcrumb(f.name(), "/data-extensions/in/" + f.id()));
    }
    return crumbs;
  }

  @Section(value = " ", frameless = true)
  @Label("")
  Callable<Component> content =
      () ->
          TabLayout.builder()
              .tabs(
                  List.of(
                      Tab.builder().label("Properties").active(true).content(properties()).build(),
                      Tab.builder()
                          .label("Records")
                          .content(Island.of("/data-extensions/de/" + id + "/records", RecordsList.class))
                          .build()))
              .build();

  Component properties() {
    var e = record();
    var s = Catalog.settings(id);
    var left =
        Card.builder()
            .style("flex: 1 1 0; min-width: 0;")
            .content(
                VerticalLayout.builder()
                    .content(
                        List.of(
                            prop("External key", e.externalKey()),
                            HorizontalLayout.builder()
                                .style("gap: 3rem;")
                                .content(
                                    List.of(
                                        prop("Created", WHEN.format(s.created())),
                                        prop("Modified", WHEN.format(e.lastModified()))))
                                .build(),
                            HorizontalLayout.builder()
                                .style("align-items: flex-end; gap: 1rem;")
                                .content(
                                    List.of(
                                        prop(
                                            "Location",
                                            Catalog.folder(e.folderId())
                                                .map(Catalog.Folder::name)
                                                .orElse("")),
                                        link("Change location", "changeLocation")))
                                .build(),
                            prop("Type", "Standard"),
                            Card.builder()
                                .content(
                                    HorizontalLayout.builder()
                                        .style("gap: 3rem; align-items: flex-start; width: 100%;")
                                        .content(
                                            List.of(
                                                prop("Used for sending", yesNo(s.usedForSending())),
                                                prop("Used for testing", yesNo(s.usedForTesting())),
                                                link("Edit", "editSending")))
                                        .build())
                                .build(),
                            new Separator(),
                            HorizontalLayout.builder()
                                .style("gap: 3rem; align-items: flex-start;")
                                .content(
                                    List.of(
                                        VerticalLayout.builder()
                                            .content(
                                                List.of(
                                                    heading("Control settings"),
                                                    Text.builder()
                                                        .text("Delete data extension permissions")
                                                        .container(TextContainer.h5)
                                                        .build(),
                                                    caption(
                                                        "Allow users to delete this data extension"),
                                                    Text.builder()
                                                        .text("Attribute permissions")
                                                        .container(TextContainer.h5)
                                                        .build(),
                                                    caption(
                                                        "Allow users to modify existing and add"
                                                            + " additional attributes")))
                                            .build(),
                                        VerticalLayout.builder()
                                            .content(
                                                List.of(
                                                    heading("Data retention"),
                                                    caption(s.retention())))
                                            .build()))
                                .build()))
                    .build())
            .build();
    var count =
        Card.builder()
            .content(
                HorizontalLayout.builder()
                    .style("justify-content: space-between; align-items: flex-start; width: 100%;")
                    .content(
                        List.of(
                            VerticalLayout.builder()
                                .style("gap: 0;")
                                .content(
                                    List.of(
                                        Text.builder()
                                            .text(String.format(Locale.ENGLISH, "%,d", e.recordCount()))
                                            .size(TextSize.xl)
                                            .container(TextContainer.h1)
                                            .noMargins(true)
                                            .build(),
                                        caption("Records")))
                                .build(),
                            VerticalLayout.builder()
                                .style("align-items: flex-end; gap: .25rem;")
                                .content(
                                    List.of(
                                        HorizontalLayout.builder()
                                            .content(
                                                List.of(
                                                    button("Export", "exportRecords"),
                                                    button("Import", "importRecords")))
                                            .build(),
                                        caption("Last refreshed: never")))
                                .build()))
                    .build())
            .build();
    var attributes =
        Island.of("/data-extensions/de/" + id + "/attributes", AttributesList.class);
    var right =
        VerticalLayout.builder()
            .style("flex: 1 1 0; min-width: 0;")
            .content(List.of(count, attributes))
            .build();
    return Columns.of(List.of(Columns.fill(), Columns.fill()), left, right);
  }

  private static Component prop(String label, String value) {
    return VerticalLayout.builder()
        .style("gap: 0;")
        .content(
            List.of(
                Text.builder().text(label.toUpperCase()).size(TextSize.xs).noMargins(true).build(),
                Text.builder().text(value == null || value.isBlank() ? "—" : value).noMargins(true).build()))
        .build();
  }

  private static Component heading(String text) {
    return Text.builder().text(text.toUpperCase()).size(TextSize.xs).noMargins(true).build();
  }

  private static Component caption(String text) {
    return Text.builder().text(text).size(TextSize.s).noMargins(true).build();
  }

  private static Button link(String label, String actionId) {
    return Button.builder()
        .id(actionId)
        .label(label)
        .actionId(actionId)
        .buttonStyle(ButtonStyle.tertiary)
        .build();
  }

  private static Button button(String label, String actionId) {
    return Button.builder()
        .id(actionId)
        .label(label)
        .actionId(actionId)
        .buttonStyle(ButtonStyle.primary)
        .build();
  }

  private static String yesNo(boolean b) {
    return b ? "Yes" : "No";
  }

  @Action
  Object changeLocation() {
    return Dialog.builder()
        .headerTitle("Change location")
        .content(new EmbeddedView(new MoveForm(List.of(id))))
        .width("30rem")
        .closeButtonOnHeader(true)
        .build();
  }

  @Action
  Object editSending() {
    return Drawer.builder()
        .headerTitle("Sending and testing")
        .content(new EmbeddedView(new SendingForm(id)))
        .build();
  }

  @Action
  Object exportRecords() {
    return new Message("Export of " + record().name() + " queued");
  }

  @Action
  Object importRecords() {
    return new Message("Import is not part of this demo");
  }

  @Action
  Object reload() {
    return this;
  }

  @Toolbar
  @Label("Delete")
  Object delete() {
    Catalog.delete(List.of(id));
    return URI.create("/data-extensions");
  }
}
