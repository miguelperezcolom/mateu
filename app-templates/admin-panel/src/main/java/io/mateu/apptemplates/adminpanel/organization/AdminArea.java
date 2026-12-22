package io.mateu.apptemplates.adminpanel.organization;

import io.mateu.apptemplates.common.backend.Backend;
import io.mateu.apptemplates.common.identity.UserOptions;
import io.mateu.uidl.annotations.Action;
import io.mateu.uidl.annotations.Colspan;
import io.mateu.uidl.annotations.Label;
import io.mateu.uidl.annotations.Lookup;
import io.mateu.uidl.annotations.Overline;
import io.mateu.uidl.annotations.ReadOnly;
import io.mateu.uidl.annotations.Section;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.annotations.Toc;
import io.mateu.uidl.annotations.Toolbar;
import io.mateu.uidl.data.Button;
import io.mateu.uidl.data.ButtonColor;
import io.mateu.uidl.data.ButtonStyle;
import io.mateu.uidl.data.Card;
import io.mateu.uidl.data.HorizontalLayout;
import io.mateu.uidl.data.Message;
import io.mateu.uidl.data.Text;
import io.mateu.uidl.data.VerticalLayout;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.PostHydrationHandler;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotEmpty;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Callable;
import org.springframework.beans.factory.annotation.Autowired;

/**
 * The organization's admin area — the «Admin area» page template (#1615): sections with a sticky
 * index, ending in the DANGER ZONE, where each irreversible action is in the error colour behind
 * a question that names its consequence. Reads and writes the {@code organizations} port (key
 * {@code current}).
 */
@Overline("Administration")
@Title("Organization")
@Toc
public class AdminArea implements PostHydrationHandler {

  static final String CURRENT = "current";

  @Autowired Backend backend;

  @Section("General")
  @NotEmpty
  public String name;

  @Section("General")
  public Organization.Region region;

  @Section("General")
  @Email
  @Label("Billing e-mail")
  public String billingEmail;

  @Section("Plan")
  @ReadOnly
  public Organization.Plan plan;

  @Section("Plan")
  @ReadOnly
  public int members;

  @Section("Plan")
  @ReadOnly
  @Lookup(search = UserOptions.class, label = UserOptions.class)
  public String owner;

  @Section("Plan")
  @ReadOnly
  @Label("Created")
  public LocalDateTime createdAt;

  @Section("Danger zone")
  @Label("New owner (for a transfer)")
  @Lookup(search = UserOptions.class, label = UserOptions.class)
  public String newOwner;

  @Section("Danger zone")
  @Label("")
  @Colspan(2)
  public Callable<Component> dangerZone =
      () ->
          Card.builder()
              .content(
                  VerticalLayout.builder()
                      .spacing(true)
                      .content(
                          List.of(
                              new Text("These actions cannot be undone from here. Each one asks first."),
                              HorizontalLayout.builder()
                                  .spacing(true)
                                  .content(
                                      List.of(
                                          danger("exportData", "Export all data",
                                              "Export every record of the organization? You get an e-mail with the link."),
                                          danger("transferOwnership", "Transfer ownership",
                                              "Hand the organization to the new owner? You stay an administrator."),
                                          danger("closeOrganization", "Close the organization",
                                              "Close the organization? Every member loses access; the data is deleted after 30 days.")))
                                  .build()))
                      .build())
              .build();

  static Button danger(String actionId, String label, String question) {
    return Button.builder()
        .label(label)
        .actionId(actionId)
        .color(ButtonColor.error)
        .confirm(question)
        .build();
  }

  @Override
  public void onHydrated(HttpRequest httpRequest) {
    if (name == null) {
      load();
    }
  }

  void load() {
    var org = port().get(CURRENT).orElseThrow();
    name = org.name();
    region = org.region();
    billingEmail = org.billingEmail();
    plan = org.plan();
    members = org.members();
    owner = org.owner();
    createdAt = org.createdAt();
  }

  @Toolbar(buttonStyle = ButtonStyle.primary)
  public Object save() {
    var current = port().get(CURRENT).orElseThrow();
    port().update(
        CURRENT,
        new Organization(
            current.id(), name, current.plan(), region, current.owner(), billingEmail,
            current.members(), current.createdAt()));
    load();
    return List.of(this, Message.success("Saved"));
  }

  @Action
  public Message exportData() {
    return Message.success(port().act(CURRENT, "export-data").message());
  }

  @Action
  public Object transferOwnership() {
    if (newOwner == null || newOwner.isBlank()) {
      return Message.warning("Pick the new owner first");
    }
    var result = port().act(CURRENT, "transfer-ownership", Map.of("newOwner", newOwner), Map.of());
    newOwner = null;
    load();
    return List.of(this, Message.success(result.message()));
  }

  @Action
  public Message closeOrganization() {
    return Message.warning(port().act(CURRENT, "close").message());
  }

  private io.mateu.apptemplates.common.backend.ResourcePort<Organization> port() {
    return backend.port("organizations", Organization.class);
  }
}
