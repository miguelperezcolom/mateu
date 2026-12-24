package com.example.deferred;

import io.mateu.core.infra.declarative.orchestrators.editableview.AutoEditableView;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.interfaces.HttpRequest;

@UI("/guest-view")
public class GuestView extends AutoEditableView<Guest> {
  @Override
  public Guest load(HttpRequest httpRequest) {
    return GuestStore.stored();
  }

  @Override
  public void persist(Guest guest, HttpRequest httpRequest) {
    DeferredApp.SAVED.add("view");
  }
}
