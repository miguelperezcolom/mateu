package io.mateu.explorer;

import io.mateu.uidl.annotations.App;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.Menu;
import io.mateu.uidl.data.RouteLink;
import io.mateu.uidl.fluent.AppVariant;
import io.mateu.uidl.interfaces.Actionable;
import io.mateu.uidl.interfaces.HomeRouteSupplier;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.MenuSupplier;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.yaml.snakeyaml.Yaml;

/** Keep the matrix's route state and navigation intact while switching web renderers. */
@UI("/gallery")
@Title("Component gallery")
@App(AppVariant.MENU_ON_LEFT)
public class Gallery implements MenuSupplier, HomeRouteSupplier {
  @Override
  public String homeRoute() {
    return "overview";
  }

  @Override
  @SuppressWarnings("unchecked")
  public List<Actionable> menu(HttpRequest request) {
    var menu = new ArrayList<Actionable>();
    try (var in = Gallery.class.getResourceAsStream("/specs/ui/gallery/app.yaml")) {
      Map<String, List<Map<String, Object>>> app = new Yaml().load(in);
      for (var group : app.get("menu")) {
        var links = new ArrayList<Actionable>();
        for (var link : (List<Map<String, String>>) group.get("submenu")) {
          links.add(new RouteLink("/" + link.get("route"), link.get("label")));
        }
        menu.add(new Menu("/group-" + menu.size(), (String) group.get("label"), links));
      }
    } catch (IOException e) {
      throw new UncheckedIOException(e);
    }
    return menu;
  }
}
