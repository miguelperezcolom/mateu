package io.mateu.apptemplates.common.identity;

import io.mateu.apptemplates.common.backend.Backend;
import io.mateu.apptemplates.common.backend.PortCrudStore;
import io.mateu.core.infra.declarative.orchestrators.crud.AutoCrud;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.interfaces.CrudStore;
import org.springframework.beans.factory.annotation.Autowired;

/** Teams — «Create and edit, drawer». */
@Title("Teams")
public class Teams extends AutoCrud<Team> {

  @Autowired Backend backend;

  @Override
  public CrudStore<Team> store() {
    return new PortCrudStore<>(backend.port("teams", Team.class));
  }

  @Override
  public boolean editInDrawer() {
    return true;
  }
}
