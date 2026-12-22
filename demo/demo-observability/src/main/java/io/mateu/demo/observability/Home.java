package io.mateu.demo.observability;

import io.mateu.uidl.annotations.App;
import io.mateu.uidl.annotations.Menu;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.interfaces.HomeRouteSupplier;

/** The shell: an order desk with actions that touch the database and a downstream service. */
@UI("")
@Title("Mateu — observability demo")
@App
public class Home implements HomeRouteSupplier {

  @Menu OrderDesk desk;

  @Menu Orders orders;

  @Override
  public String homeRoute() {
    return "desk";
  }
}
