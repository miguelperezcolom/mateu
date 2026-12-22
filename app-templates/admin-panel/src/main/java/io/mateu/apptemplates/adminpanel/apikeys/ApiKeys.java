package io.mateu.apptemplates.adminpanel.apikeys;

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

/** API keys — list, create, revoke one or the checked ones. */
@Title("API keys")
public class ApiKeys extends AutoCrud<ApiKey> {

  @Autowired Backend backend;

  @Override
  public CrudStore<ApiKey> store() {
    return new PortCrudStore<>(backend.port("api-keys", ApiKey.class));
  }

  @ListToolbarButton(confirmationRequired = true)
  @Toolbar(buttonColor = ButtonColor.error, order = 10)
  @Action(confirmationMessage = "Anything using these keys stops working at once.")
  @Label("Revoke")
  public Message revokeSelected(List<ApiKey> selection) {
    var result =
        backend.port("api-keys", ApiKey.class)
            .actOnSelection(selection.stream().map(ApiKey::id).toList(), "revoke", Map.of());
    var text = result.summary("revoked");
    return result.failed().isEmpty() ? Message.success(text) : Message.warning(text);
  }

  @ViewToolbarButton(confirmationRequired = true)
  @Toolbar(buttonColor = ButtonColor.error)
  @Action(confirmationMessage = "Anything using this key stops working at once.")
  @Label("Revoke")
  public Message revoke(ApiKey key) {
    return Message.success(backend.port("api-keys", ApiKey.class).act(key.id(), "revoke").message());
  }
}
