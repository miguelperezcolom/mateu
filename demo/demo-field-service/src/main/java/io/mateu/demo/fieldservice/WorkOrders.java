package io.mateu.demo.fieldservice;

import io.mateu.core.infra.declarative.orchestrators.crud.AutoCrud;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.interfaces.CrudStore;

/** The technician's jobs: listed, opened, edited and created on the phone, offline too. */
@Title("Work orders")
public class WorkOrders extends AutoCrud<WorkOrder> {

  @Override
  public CrudStore<WorkOrder> store() {
    return Stores.WORK_ORDERS;
  }
}
