package io.mateu.apptemplates.opsconsole.catalogue;

import io.mateu.apptemplates.common.backend.Backend;
import io.mateu.apptemplates.common.backend.PortCrudStore;
import io.mateu.apptemplates.opsconsole.model.Resource;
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

/** The catalogue of what can run — pause and resume one or many; the 24 h figures come from the backend. */
@Title("Resources")
public class Resources extends AutoCrud<Resource> {

  @Autowired Backend backend;

  @Override
  public CrudStore<Resource> store() {
    return new PortCrudStore<>(backend.port("resources", Resource.class));
  }

  @ListToolbarButton
  @Toolbar(order = 10)
  @Label("Pause")
  public Message pauseSelected(List<Resource> selection) {
    return batch(selection, "pause", "paused");
  }

  @ListToolbarButton
  @Toolbar(order = 11)
  @Label("Resume")
  public Message resumeSelected(List<Resource> selection) {
    return batch(selection, "resume", "resumed");
  }

  @ViewToolbarButton
  @Label("Pause")
  public Message pause(Resource resource) {
    return Message.success(backend.port("resources", Resource.class).act(resource.id(), "pause").message());
  }

  @ViewToolbarButton
  @Label("Resume")
  public Message resume(Resource resource) {
    return Message.success(backend.port("resources", Resource.class).act(resource.id(), "resume").message());
  }

  private Message batch(List<Resource> selection, String action, String verb) {
    var result = backend.port("resources", Resource.class)
        .actOnSelection(selection.stream().map(Resource::id).toList(), action, Map.of());
    return result.failed().isEmpty() ? Message.success(result.summary(verb)) : Message.warning(result.summary(verb));
  }
}
