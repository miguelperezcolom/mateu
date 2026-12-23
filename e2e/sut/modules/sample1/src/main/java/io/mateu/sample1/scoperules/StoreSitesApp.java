package io.mateu.sample1.scoperules;

import io.mateu.uidl.annotations.AppContext;
import io.mateu.uidl.annotations.Menu;
import io.mateu.uidl.annotations.UI;

/**
 * Field rules by scope: a chain of stores with a site picker in the header. The customer form's
 * required / hidden / read-only fields come from {@link StoreFieldRules} and change when another
 * site is picked (the route reloads against the new context).
 */
@UI("/store-sites")
public class StoreSitesApp {

  public enum Site {
    Barcelona,
    Madrid,
    Lisbon
  }

  @AppContext(label = "Store")
  Site site;

  @Menu StoreCustomer customer;
}
