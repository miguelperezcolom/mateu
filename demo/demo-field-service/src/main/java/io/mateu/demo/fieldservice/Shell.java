package io.mateu.demo.fieldservice;

import io.mateu.uidl.annotations.Icon;
import io.mateu.uidl.annotations.Menu;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.interfaces.HomeRouteSupplier;
import io.mateu.uidl.interfaces.IconKey;

/**
 * The app shell. Its offline manifest — which datasets a phone downloads and which of these screens
 * work without connection — is {@code specs/ui/offline.yaml}.
 */
@UI("")
@Title("Field service")
public class Shell implements HomeRouteSupplier {

  @Menu
  @Icon(IconKey.Wrench)
  WorkOrders workOrders;

  @Menu
  @Icon(IconKey.ClipboardCheck)
  Inspections inspections;

  @Menu
  @Icon(IconKey.Package)
  Products products;

  /** The YAML Parts catalogue (specs/ui/parts*.yaml): no Java behind it, offline too. */
  @Menu
  @Icon(IconKey.Cubes)
  @io.mateu.uidl.annotations.Label("Parts catalogue")
  String partsCatalogue = "/parts";

  @Override
  public String homeRoute() {
    return "workOrders";
  }
}
