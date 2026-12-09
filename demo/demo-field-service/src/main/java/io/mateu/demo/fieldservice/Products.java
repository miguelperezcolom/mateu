package io.mateu.demo.fieldservice;

import io.mateu.core.infra.declarative.orchestrators.crud.AutoCrud;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.interfaces.CrudStore;

/** The catalogue: on the device a read-only copy (the {@code products} dataset, DOWN). */
@Title("Products")
public class Products extends AutoCrud<Product> {

  @Override
  public CrudStore<Product> store() {
    return Stores.PRODUCTS;
  }
}
