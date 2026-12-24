package com.example.deferred;

import io.mateu.core.infra.declarative.orchestrators.crud.AutoCrud;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.interfaces.CrudStore;

/** Its forms open in a drawer over the list. */
@UI("/guests-drawer")
public class GuestDrawer extends AutoCrud<Guest> {
  @Override
  public boolean editInDrawer() {
    return true;
  }

  @Override
  public CrudStore<Guest> store() {
    return new GuestStore();
  }
}
