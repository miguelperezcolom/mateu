package io.mateu.apptemplates.adminpanel.flags;

import io.mateu.apptemplates.common.backend.Backend;
import io.mateu.apptemplates.common.backend.PortCrudStore;
import io.mateu.core.infra.declarative.orchestrators.crud.AutoCrud;
import io.mateu.uidl.annotations.Label;
import io.mateu.uidl.annotations.ListToolbarButton;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.annotations.Toolbar;
import io.mateu.uidl.annotations.ViewToolbarButton;
import io.mateu.uidl.data.Message;
import io.mateu.uidl.interfaces.CrudStore;
import java.util.List;
import java.util.Map;
import org.springframework.beans.factory.annotation.Autowired;

/** Feature flags — switch features on and off, one or many at a time, with a rollout share. */
@Title("Feature flags")
public class FeatureFlags extends AutoCrud<FeatureFlag> {

  @Autowired Backend backend;

  @Override
  public CrudStore<FeatureFlag> store() {
    return new PortCrudStore<>(backend.port("feature-flags", FeatureFlag.class));
  }

  @ListToolbarButton
  @Toolbar(order = 10)
  @Label("Enable")
  public Message enableSelected(List<FeatureFlag> selection) {
    return batch(selection, "enable", "enabled");
  }

  @ListToolbarButton
  @Toolbar(order = 11)
  @Label("Disable")
  public Message disableSelected(List<FeatureFlag> selection) {
    return batch(selection, "disable", "disabled");
  }

  @ViewToolbarButton
  @Label("Enable")
  public Message enable(FeatureFlag flag) {
    return Message.success(backend.port("feature-flags", FeatureFlag.class).act(flag.id(), "enable").message());
  }

  @ViewToolbarButton
  @Label("Disable")
  public Message disable(FeatureFlag flag) {
    return Message.success(backend.port("feature-flags", FeatureFlag.class).act(flag.id(), "disable").message());
  }

  private Message batch(List<FeatureFlag> selection, String action, String verb) {
    var result =
        backend.port("feature-flags", FeatureFlag.class)
            .actOnSelection(selection.stream().map(FeatureFlag::id).toList(), action, Map.of());
    var text = result.summary(verb);
    return result.failed().isEmpty() ? Message.success(text) : Message.warning(text);
  }
}
