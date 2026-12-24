package com.example.deferred;

import io.mateu.core.infra.declarative.orchestrators.crud.AutoCrud;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.interfaces.CrudStore;

@UI("/guests")
public class GuestCrud extends AutoCrud<Guest> {
  @Override
  public CrudStore<Guest> store() {
    return new GuestStore();
  }
}
