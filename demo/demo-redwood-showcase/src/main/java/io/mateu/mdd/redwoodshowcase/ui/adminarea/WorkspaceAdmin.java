package io.mateu.mdd.redwoodshowcase.ui.adminarea;

import io.mateu.uidl.annotations.Action;
import io.mateu.uidl.annotations.Label;
import io.mateu.uidl.annotations.Overline;
import io.mateu.uidl.annotations.ReadOnly;
import io.mateu.uidl.annotations.Section;
import io.mateu.uidl.annotations.Status;
import io.mateu.uidl.annotations.StatusMapping;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.annotations.Toc;
import io.mateu.uidl.annotations.Toolbar;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.Button;
import io.mateu.uidl.data.ButtonColor;
import io.mateu.uidl.data.ButtonStyle;
import io.mateu.uidl.data.Card;
import io.mateu.uidl.data.HorizontalLayout;
import io.mateu.uidl.data.Message;
import io.mateu.uidl.data.StatusType;
import io.mateu.uidl.data.Text;
import io.mateu.uidl.data.VerticalLayout;
import io.mateu.uidl.fluent.Component;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotEmpty;
import java.util.List;
import java.util.concurrent.Callable;

/**
 * The «Admin area» template: one object's administration (a workspace) as a long page of
 * sections with a sticky index to jump between them (@Toc) — general, members, security,
 * integrations — ending in a DANGER ZONE: the irreversible actions, set apart in their own panel,
 * each in the error colour and behind a question that names the consequence. Documented in
 * doc/…/ux-patterns/admin-area.md; the same screen in YAML is the gallery page tpl-admin-area.
 */
@UI("/admin-area-demo")
@Overline("Administration")
@Title("Storefront workspace")
@Toc
public class WorkspaceAdmin {

  public enum Visibility {
    PRIVATE,
    INTERNAL,
    PUBLIC
  }

  public enum Role {
    OWNER,
    MAINTAINER,
    DEVELOPER,
    VIEWER
  }

  public record Member(String name, String email, Role role) {}

  public record Integration(
      String name,
      @Status(
              defaultStatus = StatusType.NONE,
              mappings = {
                @StatusMapping(from = "Connected", to = StatusType.SUCCESS),
                @StatusMapping(from = "Failing", to = StatusType.DANGER)
              })
          String state,
      String lastEvent) {}

  @Section("General")
  @NotEmpty
  String name = "Storefront";

  @Section("General")
  String description = "The web shop, its checkout and the order API";

  @Section("General")
  Visibility visibility = Visibility.INTERNAL;

  @Section("Members")
  @Label("")
  @ReadOnly
  List<Member> members =
      List.of(
          new Member("Amara Okafor", "amara@example.com", Role.OWNER),
          new Member("Jonas Lindgren", "jonas@example.com", Role.MAINTAINER),
          new Member("Lucía Ferrer", "lucia@example.com", Role.DEVELOPER),
          new Member("Wei Zhang", "wei@example.com", Role.VIEWER));

  @Section("Security")
  @Label("Require two-step sign-in")
  boolean twoStep = true;

  @Section("Security")
  @Label("Sign out after (minutes idle)")
  @Min(5)
  @Max(720)
  int idleMinutes = 60;

  @Section("Security")
  @Label("Allowed IP ranges")
  String allowedRanges = "10.0.0.0/8, 192.168.10.0/24";

  @Section("Integrations")
  @Label("")
  @ReadOnly
  List<Integration> integrations =
      List.of(
          new Integration("Chat notifications", "Connected", "2 minutes ago"),
          new Integration("Issue tracker", "Connected", "1 hour ago"),
          new Integration("Error reporting", "Failing", "Token expired yesterday"));

  @Section("Danger zone")
  @Label("")
  Callable<Component> dangerZone =
      () ->
          Card.builder()
              .content(
                  VerticalLayout.builder()
                      .spacing(true)
                      .content(
                          List.of(
                              new Text(
                                  "These actions cannot be undone from here. Each one asks first."),
                              HorizontalLayout.builder()
                                  .spacing(true)
                                  .content(
                                      List.of(
                                          dangerButton(
                                              "transferOwnership",
                                              "Transfer ownership",
                                              "Hand Storefront to another owner? You stay a"
                                                  + " maintainer."),
                                          dangerButton(
                                              "archiveWorkspace",
                                              "Archive workspace",
                                              "Archive Storefront? It becomes read-only for"
                                                  + " everyone."),
                                          dangerButton(
                                              "deleteWorkspace",
                                              "Delete workspace",
                                              "Delete Storefront and its 4 members' access? This"
                                                  + " cannot be undone.")))
                                  .build()))
                      .build())
              .build();

  static Button dangerButton(String actionId, String label, String question) {
    return Button.builder()
        .label(label)
        .actionId(actionId)
        .color(ButtonColor.error)
        .confirm(question)
        .build();
  }

  @Toolbar(buttonStyle = ButtonStyle.primary)
  public Message save() {
    return Message.success("Settings of " + name + " saved");
  }

  @Action
  public Message transferOwnership() {
    return Message.success("Ownership transfer sent to Jonas Lindgren");
  }

  @Action
  public Message archiveWorkspace() {
    return Message.warning("Storefront archived");
  }

  @Action
  public Message deleteWorkspace() {
    return Message.error("Storefront scheduled for deletion in 7 days");
  }
}
