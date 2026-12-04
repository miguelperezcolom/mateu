package com.example.bank;

import io.mateu.uidl.annotations.Menu;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.interfaces.HomeRouteSupplier;

/** The app: a menu with the four screens; the transfer opens first. */
@UI("")
@Title("Mateu Bank")
public class Bank implements HomeRouteSupplier {

  @Menu Transfer transfer;

  @Menu Payees payees;

  @Menu Movements movements;

  @Menu Authenticator authenticator;

  @Override
  public String homeRoute() {
    return "transfer";
  }
}
