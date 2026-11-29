package io.mateu.demo.fieldservice;

import io.mateu.uidl.annotations.Menu;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.interfaces.HomeRouteSupplier;

/**
 * The app shell. Its offline manifest — which datasets a phone downloads and which of these screens
 * work without connection — is {@code specs/ui/offline.yaml}.
 */
@UI("")
@Title("Field service")
public class Shell implements HomeRouteSupplier {

  @Menu WorkOrders workOrders;

  @Menu Inspections inspections;

  @Menu Products products;

  @Override
  public String homeRoute() {
    return "workOrders";
  }
}
