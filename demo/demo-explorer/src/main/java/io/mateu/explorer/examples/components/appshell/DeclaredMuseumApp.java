package io.mateu.explorer.examples.components.appshell;

import io.mateu.uidl.annotations.App;
import io.mateu.uidl.annotations.Menu;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.annotations.UI;

/** The mount declares two menu entries for the museum. */
@UI("/museum-app")
@App
@Title("City Museum")
public class DeclaredMuseumApp {
  @Menu Collection collection;
  @Menu Visitors visitors;

  public static class Collection {
    public String artwork = "Sunflowers";
  }

  public static class Visitors {
    public int count = 42;
  }
}
