package com.example.bank;

import io.mateu.core.infra.declarative.orchestrators.crud.AutoCrud;
import io.mateu.uidl.annotations.StepUp;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.interfaces.CrudStore;

/**
 * The payees: a whole CRUD where adding or changing a payee, or deleting one, asks the user to
 * confirm who they are ({@code @StepUp} on the class names the crud's own actions). Reading the list
 * does not.
 */
@Title("Payees")
@StepUp(method = "totp", actions = {"create", "save", "delete"})
public class Payees extends AutoCrud<Payee> {

  @Override
  public CrudStore<Payee> store() {
    return PayeeStore.INSTANCE;
  }
}
