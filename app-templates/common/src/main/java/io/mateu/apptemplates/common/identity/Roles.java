package io.mateu.apptemplates.common.identity;

import io.mateu.apptemplates.common.backend.Backend;
import io.mateu.apptemplates.common.backend.PortCrudStore;
import io.mateu.core.infra.declarative.orchestrators.crud.AutoCrud;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.interfaces.CrudStore;
import org.springframework.beans.factory.annotation.Autowired;

/** Roles — «Create and edit, drawer»: a handful of fields, edited without leaving the list. */
@Title("Roles")
public class Roles extends AutoCrud<Role> {

  @Autowired Backend backend;

  @Override
  public CrudStore<Role> store() {
    return new PortCrudStore<>(backend.port("roles", Role.class));
  }

  @Override
  public boolean editInDrawer() {
    return true;
  }
}
