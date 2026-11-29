package io.mateu.demo.fieldservice;

import io.mateu.core.infra.declarative.orchestrators.crud.AutoCrud;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.interfaces.CrudStore;

/** Inspections recorded on site: written offline, uploaded at the next sync (UP). */
@Title("Inspections")
public class Inspections extends AutoCrud<Inspection> {

  @Override
  public CrudStore<Inspection> store() {
    return Stores.INSPECTIONS;
  }
}
