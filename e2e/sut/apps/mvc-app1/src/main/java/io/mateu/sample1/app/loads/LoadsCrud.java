package io.mateu.sample1.app.loads;

import io.mateu.core.infra.declarative.orchestrators.crud.AutoCrud;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.interfaces.CrudStore;

@UI("/loads-crud")
@Title("Guests")
public class LoadsCrud extends AutoCrud<LoadsGuest> {
  @Override
  public CrudStore<LoadsGuest> store() {
    return new LoadsStore();
  }
}
