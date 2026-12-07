package io.mateu.sample1;

import io.mateu.uidl.annotations.Action;
import io.mateu.uidl.annotations.Label;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.annotations.Toolbar;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.Button;
import io.mateu.uidl.data.ButtonStyle;
import io.mateu.uidl.data.Dialog;
import io.mateu.uidl.data.HorizontalLayout;
import io.mateu.uidl.data.Message;
import java.util.List;

/**
 * Hierarchical actions (design/backoffice-components.md §B) on a page: a toolbar menu three
 * levels deep ("Documents" › "Print" › "Formats"), a named section, a separator, an item enabled
 * only for an OPEN order (with the reason it is not), an item shown only to admins, an item that
 * asks before it runs, and a dialog whose footer has more buttons than fit (overflow into "More").
 *
 * <p>Every action answers a message naming itself, so a test can tell which one ran. The listing
 * half lives at {@code /hierarchical-actions-listing} ({@link HierarchicalActionsListing}).
 */
@UI("/hierarchical-actions")
@Title("Hierarchical actions")
public class HierarchicalActionsPage {

  @Label("Order")
  String code = "ORD-001";

  /** OPEN enables "Invoice"; anything else disables it, with its reason. */
  String status = "OPEN";

  @Toolbar(
      group = "Documents",
      order = 1,
      enabledWhen = "state.status == 'OPEN'",
      disabledReason = "Only open orders can be invoiced")
  public Message invoice() {
    return Message.success("invoice");
  }

  @Toolbar(group = "Documents/Print", order = 2)
  @Label("Labels")
  public Message printLabels() {
    return Message.success("printLabels");
  }

  @Toolbar(group = "Documents/Print", order = 3)
  @Label("Delivery note")
  public Message printNote() {
    return Message.success("printNote");
  }

  @Toolbar(group = "Documents/Print/Formats", order = 4)
  @Label("A4")
  public Message printA4() {
    return Message.success("printA4");
  }

  @Toolbar(group = "Documents/Print/Formats", order = 5)
  @Label("Letter")
  public Message printLetter() {
    return Message.success("printLetter");
  }

  @Toolbar(group = "Documents", section = "Export", order = 6)
  @Label("CSV")
  public Message exportCsv() {
    return Message.success("exportCsv");
  }

  @Toolbar(
      group = "Documents",
      section = "Export",
      order = 7,
      confirm = "Export ${state.code} as PDF?")
  @Label("PDF")
  public Message exportPdf() {
    return Message.success("exportPdf");
  }

  @Toolbar(
      group = "Documents",
      separatorBefore = true,
      order = 8,
      visibleWhen = "appState.role === 'admin'")
  public Message archive() {
    return Message.success("archive");
  }

  @Toolbar(order = 9)
  public Message closeOrder() {
    status = "CLOSED";
    return Message.success("closeOrder");
  }

  @Toolbar(order = 10)
  public Message reopenOrder() {
    status = "OPEN";
    return Message.success("reopenOrder");
  }

  @Toolbar(order = 11)
  public Dialog openDialog() {
    return Dialog.builder()
        .id("hierarchical-actions-dialog")
        .headerTitle("Many actions")
        .closeButtonOnHeader(true)
        .content(new io.mateu.uidl.data.Text("A footer with more buttons than fit."))
        .footer(
            HorizontalLayout.builder()
                .content(
                    List.of(
                        Button.builder()
                            .label("Approve")
                            .actionId("approve")
                            .buttonStyle(ButtonStyle.primary)
                            .build(),
                        new Button("Reject", "reject"),
                        new Button("Escalate", "escalate"),
                        new Button("Reassign", "reassign"),
                        new Button("Add note", "addNote"),
                        new Button("Print summary", "printSummary"),
                        new Button("Export history", "exportHistory")))
                .build())
        .build();
  }

  // the dialog footer's buttons: declared, so the page claims them
  @Action
  public Message approve() {
    return Message.success("approve");
  }

  @Action
  public Message reject() {
    return Message.success("reject");
  }

  @Action
  public Message escalate() {
    return Message.success("escalate");
  }

  @Action
  public Message reassign() {
    return Message.success("reassign");
  }

  @Action
  public Message addNote() {
    return Message.success("addNote");
  }

  @Action
  public Message printSummary() {
    return Message.success("printSummary");
  }

  @Action
  public Message exportHistory() {
    return Message.success("exportHistory");
  }

}
