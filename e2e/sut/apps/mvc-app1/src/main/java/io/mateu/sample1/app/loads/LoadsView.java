package io.mateu.sample1.app.loads;

import io.mateu.core.infra.declarative.orchestrators.editableview.AutoEditableView;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.interfaces.HttpRequest;

@UI("/loads-view")
@Title("Guest")
public class LoadsView extends AutoEditableView<LoadsGuest> {
  @Override
  public LoadsGuest load(HttpRequest httpRequest) {
    return LoadsStore.stored();
  }

  @Override
  public void persist(LoadsGuest guest, HttpRequest httpRequest) {}
}
