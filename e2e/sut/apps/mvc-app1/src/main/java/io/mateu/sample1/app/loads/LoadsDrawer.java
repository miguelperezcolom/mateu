package io.mateu.sample1.app.loads;

import io.mateu.core.infra.declarative.orchestrators.crud.AutoCrud;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.interfaces.CrudStore;

/** The same guests, created and edited in a drawer over the listing. */
@UI("/loads-drawer")
@Title("Guests in a drawer")
public class LoadsDrawer extends AutoCrud<LoadsGuest> {
  @Override
  public boolean editInDrawer() {
    return true;
  }

  @Override
  public CrudStore<LoadsGuest> store() {
    return new LoadsStore();
  }
}
