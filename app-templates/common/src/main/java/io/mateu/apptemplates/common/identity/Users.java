package io.mateu.apptemplates.common.identity;

import io.mateu.apptemplates.common.backend.Backend;
import io.mateu.apptemplates.common.backend.PortCrudStore;
import io.mateu.core.infra.declarative.orchestrators.crud.AutoCrud;
import io.mateu.uidl.annotations.Action;
import io.mateu.uidl.annotations.Label;
import io.mateu.uidl.annotations.ListToolbarButton;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.annotations.Toolbar;
import io.mateu.uidl.annotations.ViewToolbarButton;
import io.mateu.uidl.data.ButtonColor;
import io.mateu.uidl.data.Message;
import io.mateu.uidl.interfaces.CrudStore;
import java.util.List;
import java.util.Map;
import org.springframework.beans.factory.annotation.Autowired;

/**
 * Users — the «Smart filter and search» + «Create and edit» page templates over the {@code users}
 * port. Creating a user invites them; suspend / reactivate run on one user (its page) or on the
 * checked rows (a per-user report), as the contract's actions say.
 */
@Title("Users")
public class Users extends AutoCrud<User> {

  @Autowired Backend backend;

  @Override
  public CrudStore<User> store() {
    return new PortCrudStore<>(backend.port("users", User.class));
  }

  @ListToolbarButton(confirmationRequired = true)
  @Toolbar(buttonColor = ButtonColor.error, order = 10)
  @Action(confirmationMessage = "Suspended users cannot sign in until they are reactivated.")
  @Label("Suspend")
  public Message suspendSelected(List<User> selection) {
    return batch(selection, "suspend", "suspended");
  }

  @ListToolbarButton
  @Toolbar(order = 11)
  @Label("Reactivate")
  public Message reactivateSelected(List<User> selection) {
    return batch(selection, "reactivate", "reactivated");
  }

  @ViewToolbarButton(confirmationRequired = true)
  @Action(confirmationMessage = "A suspended user cannot sign in until reactivated.")
  @Label("Suspend")
  public Message suspend(User user) {
    return Message.success(
        backend.port("users", User.class).act(user.id(), "suspend").message());
  }

  @ViewToolbarButton
  @Label("Reactivate")
  public Message reactivate(User user) {
    return Message.success(
        backend.port("users", User.class).act(user.id(), "reactivate").message());
  }

  @ViewToolbarButton
  @Label("Send password reset")
  public Message sendPasswordReset(User user) {
    return Message.success(
        backend.port("users", User.class).act(user.id(), "send-password-reset").message());
  }

  private Message batch(List<User> selection, String action, String verb) {
    var result =
        backend.port("users", User.class)
            .actOnSelection(selection.stream().map(User::id).toList(), action, Map.of());
    var text = result.summary(verb);
    return result.failed().isEmpty() ? Message.success(text) : Message.warning(text);
  }
}
