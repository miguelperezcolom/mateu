package io.mateu.core.domain.out.fragmentmapper.mappers;

import static io.mateu.core.domain.out.fragmentmapper.AppMappingUtils.isSelected;
import static io.mateu.uidl.Humanizer.toCamelCase;
import static io.mateu.uidl.Humanizer.toUpperCaseFirst;

import io.mateu.core.domain.out.componentmapper.TranslatorContext;
import io.mateu.dtos.MenuOptionDto;
import io.mateu.uidl.data.ContentLink;
import io.mateu.uidl.data.FieldLink;
import io.mateu.uidl.data.Menu;
import io.mateu.uidl.data.MenuSeparator;
import io.mateu.uidl.data.MethodLink;
import io.mateu.uidl.data.RemoteMenu;
import io.mateu.uidl.data.RouteLink;
import io.mateu.uidl.data.RuleLink;
import io.mateu.uidl.fluent.AppShell;
import io.mateu.uidl.interfaces.Actionable;
import java.util.List;

final class AppMenuDtoBuilder {

  static List<MenuOptionDto> buildMenu(AppShell app, String route, String appRoute) {
    return buildMenu(app, route, appRoute, null, null);
  }

  /**
   * The app's menu for {@code route}, with ONE place selected: the most specific entry matching the
   * route (exact, else the longest prefix) and the groups holding it. An entry matches its own
   * route and every route below it (a record opened from it keeps it selected), so «Open orders»
   * ({@code /orders}) matched {@code /orders/pending} too, and was shown selected beside «Pending».
   * {@code mount} is the base url the app is served at ({@code /shop}): an entry spelled with it
   * ({@code /shop/orders}, a RouteLink authored with the full path) is compared below it, since the
   * request route is mount-relative.
   */
  static List<MenuOptionDto> buildMenu(
      AppShell app,
      String route,
      String appRoute,
      String mount,
      io.mateu.uidl.interfaces.HttpRequest httpRequest) {
    var normalizedMount =
        mount == null || mount.isBlank() || "/".equals(mount) || mount.contains("://")
            ? null
            : (mount.endsWith("/") ? mount.substring(0, mount.length() - 1) : mount);
    // the query is not part of where the user is: /orders/pending?status=x is /orders/pending
    var path = route == null ? null : route.split("[?#]", 2)[0];
    var menu = buildMenu(app, app.menu(), path, appRoute, "", normalizedMount, httpRequest);
    var best = mostSpecificSelected(menu, appRoute, normalizedMount);
    return best < 0 ? menu : keepMostSpecific(menu, best, appRoute, normalizedMount);
  }

  private static List<MenuOptionDto> buildMenu(
      AppShell app,
      List<Actionable> menu,
      String route,
      String appRoute,
      String prefix,
      String mount,
      io.mateu.uidl.interfaces.HttpRequest httpRequest) {
    return menu.stream()
        .map(
            option -> {
              var path =
                  namesItsRoute(option)
                      ? asWritten(appRoute, mount, option.path())
                      : getPath(appRoute, prefix, option);
              var remote = option instanceof RemoteMenu remoteMenu ? remoteMenu : null;
              return MenuOptionDto.builder()
                  .label(remote != null ? remoteLabel(remote, path) : option.label())
                  .shellLabel(remote != null && hasText(remote.label()))
                  .routePrefix(remote != null ? remoteRoutePrefix(remote, path) : null)
                  .icon(
                      option.icon() != null
                          ? option.icon()
                          : option.presentation() != null ? option.presentation().icon() : null)
                  // card look (@Menu(display = cards) on a group, image/icon on its entries)
                  .display(
                      option.presentation() != null && option.presentation().showsCards()
                          ? "cards"
                          : null)
                  .image(option.presentation() != null ? option.presentation().image() : null)
                  .path(path)
                  .selected(selected(option, path, appRoute, route, mount))
                  // a hidden entry still travels: the renderer needs to know where its routes
                  // live (deep links, reloads), and leaves it out of the menu it draws
                  .visible(!option.hidden())
                  .itemData(DataMapper.readableValue(option.itemData(), httpRequest))
                  .submenus(
                      option instanceof Menu asMenu
                          ? buildMenu(
                              app,
                              asMenu.submenu(),
                              route,
                              appRoute,
                              // a group authored as data (YAML `type: Menu`) has no path of
                              // its own: its entries' routes are mount-relative as written —
                              // concatenating the null made them "null/check-in"
                              asMenu.path() != null
                                  ? relative(appRoute, prefix, asMenu.path())
                                  : prefix,
                              mount,
                              httpRequest)
                          : List.of())
                  .separator(option instanceof MenuSeparator)
                  .remote(option instanceof RemoteMenu)
                  .baseUrl((option instanceof RemoteMenu remoteMenu) ? remoteMenu.baseUrl() : null)
                  .route(
                      (option instanceof RemoteMenu remoteMenu)
                          ? remoteMenu.route()
                          : appRoute + path)
                  .consumedRoute(
                      (option instanceof RemoteMenu remoteMenu)
                          ? remoteMenu.consumedRoute()
                          : appRoute)
                  .serverSideType(
                      (option instanceof RemoteMenu remoteMenu)
                          ? remoteMenu.serverSideType()
                          : app.serverSideType())
                  .params((option instanceof RemoteMenu remoteMenu) ? remoteMenu.params() : null)
                  .rules(
                      (option instanceof RuleLink ruleLink)
                          ? ruleLink.rules().stream().map(RuleMapper::mapToRule).toList()
                          : List.of())
                  .uriPrefix(appRoute)
                  .description(option.description())
                  .listing(listingOf(option))
                  .build();
            })
        .toList();
  }

  /** Whether the entry matches {@code route}, as authored or spelled with the app's mount. */
  private static boolean selected(
      Actionable option, String path, String appRoute, String route, String mount) {
    var compared = option.path() == null ? null : path;
    if (isSelected(option, compared, appRoute, route)) {
      return true;
    }
    return mount != null
        && compared != null
        && compared.startsWith(mount + "/")
        && route != null
        && !route.startsWith(mount + "/")
        && isSelected(option, compared.substring(mount.length()), appRoute, route);
  }

  /** How specific a selected entry's match is: the length of its path below the mount and app. */
  private static int specificity(MenuOptionDto option, String appRoute, String mount) {
    var path = option.path();
    if (path == null) {
      return 0;
    }
    if (mount != null && path.startsWith(mount + "/")) {
      path = path.substring(mount.length());
    }
    if (appRoute != null
        && !appRoute.isEmpty()
        && !"/".equals(appRoute)
        && path.startsWith(appRoute + "/")) {
      path = path.substring(appRoute.length());
    }
    return path.length();
  }

  /** The specificity of the most specific selected entry at any depth, or -1 when none is. */
  private static int mostSpecificSelected(List<MenuOptionDto> menu, String appRoute, String mount) {
    var best = -1;
    for (var option : menu) {
      if (option.selected()) {
        best = Math.max(best, specificity(option, appRoute, mount));
      }
      best = Math.max(best, mostSpecificSelected(option.submenus(), appRoute, mount));
    }
    return best;
  }

  /**
   * The menu with only the most specific selection kept: an entry stays selected when its match is
   * as specific as the best one, a group when it still holds a selected entry (or is itself that
   * match).
   */
  private static List<MenuOptionDto> keepMostSpecific(
      List<MenuOptionDto> menu, int best, String appRoute, String mount) {
    return menu.stream()
        .map(
            option -> {
              var submenus =
                  option.submenus().isEmpty()
                      ? option.submenus()
                      : keepMostSpecific(option.submenus(), best, appRoute, mount);
              var selected =
                  option.selected()
                      && (specificity(option, appRoute, mount) >= best
                          || submenus.stream().anyMatch(AppMenuDtoBuilder::holdsSelection));
              if (selected == option.selected() && submenus == option.submenus()) {
                return option;
              }
              return option.toBuilder().selected(selected).submenus(submenus).build();
            })
        .toList();
  }

  private static boolean holdsSelection(MenuOptionDto option) {
    return option.selected()
        || option.submenus().stream().anyMatch(AppMenuDtoBuilder::holdsSelection);
  }

  /**
   * What a remote section is called until the remote answers: the shell's label when it declares
   * one, else the last segment of its path (the field name), as Mateu has always shown it.
   */
  static String remoteLabel(RemoteMenu remote, String path) {
    if (hasText(remote.label())) {
      return remote.label();
    }
    var source = hasText(remote.path()) ? remote.path() : path;
    if (!hasText(source)) {
      return null;
    }
    var segment = source.substring(source.lastIndexOf('/') + 1);
    return segment.isEmpty() ? null : TranslatorContext.translate(toUpperCaseFirst(segment));
  }

  /**
   * Where a remote section's screens live, as far as the shell can tell before the remote answers:
   * its own mount path — NOT the path of the groups it sits in, because a remote declares its
   * routes from its own root ({@code /forms/tasks} for a {@code forms} remote grouped under {@code
   * /admin}). It is a convention, not a promise: the server confirms a deep link against the
   * remote's menu (RemoteMenuHandler), and the renderer only uses it for the active section and the
   * first breadcrumb while the remote has not answered.
   */
  static String remoteRoutePrefix(RemoteMenu remote, String path) {
    var own = hasText(remote.path()) ? remote.path() : path;
    if (!hasText(own) || "/".equals(own.trim())) {
      return null;
    }
    return prepend("", own.trim());
  }

  /**
   * How the entry's listing can be narrowed from its URL, when the entry opens one (a {@code @Menu}
   * field whose type is a crud or a listing). Null for anything else.
   */
  static io.mateu.dtos.ListingDescriptorDto listingOf(Actionable option) {
    if (!(option instanceof FieldLink fieldLink)
        || fieldLink.serverSideType() == null
        || fieldLink.fieldName() == null) {
      return null;
    }
    try {
      var owner = io.mateu.core.infra.reflection.ClassLoaders.forName(fieldLink.serverSideType());
      for (Class<?> type = owner;
          type != null && !Object.class.equals(type);
          type = type.getSuperclass()) {
        try {
          return ListingDescriptorBuilder.describe(
              type.getDeclaredField(fieldLink.fieldName()).getType());
        } catch (NoSuchFieldException ignored) {
          // keep walking up
        }
      }
    } catch (LinkageError | RuntimeException e) {
      // a menu entry we cannot describe still opens
    }
    return null;
  }

  private static boolean hasText(String text) {
    return text != null && !text.isBlank();
  }

  public static String getActionId(Actionable option) {
    if (option instanceof ContentLink contentLink) {
      return contentLink.path();
    }
    if (option instanceof FieldLink fieldLink) {
      return fieldLink.fieldName();
    }
    if (option instanceof MethodLink methodLink) {
      return methodLink.methodName();
    }
    return null;
  }

  /**
   * An entry addressed by its own route ({@code @Menu String countColdRoom = "/count/cold-room"}:
   * path = route, see {@code MenuEntryMapper.namesItsRoute}) goes where it says, whatever group it
   * sits in — below the mount, never below its group.
   */
  static boolean namesItsRoute(Actionable option) {
    return io.mateu.core.domain.out.componentmapper.MenuEntryMapper.isAddressedByItsRoute(option);
  }

  private static String asWritten(String appRoute, String baseUrl, String route) {
    var own = withinMount(appRoute, withinMount(baseUrl, route));
    return own == null || own.isEmpty() ? "/" : own;
  }

  private static String getPath(String appRoute, String prefix, Actionable option) {
    if (option.path() == null) {
      // A RouteLink authored with a `route:` and no `path:` (the YAML menu shape) goes WHERE IT
      // SAYS. Deriving the path from the label only coincided with the route while label and route
      // were the same word ("People" → /people); "Virtual cloud networks" → /virtualCloudNetworks
      // pointed the menu at a route that does not exist.
      if (option instanceof RouteLink routeLink
          && routeLink.route() != null
          && !routeLink.route().isBlank()) {
        return relative(appRoute, prefix, routeLink.route());
      }
      return prepend(prefix, toCamelCase(option.label()));
    }
    if (option instanceof RouteLink
        || option instanceof ContentLink
        || option instanceof FieldLink
        || option instanceof MethodLink) {
      return relative(appRoute, prefix, option.path());
    }
    if (option instanceof RemoteMenu remoteMenu) {
      return remoteMenu.path().startsWith(prefix)
          ? remoteMenu.path()
          : prepend(prefix, remoteMenu.path());
    }
    if (option instanceof Menu) {
      // a group's own path, below the group it sits in — the same rule as its entries
      return relative(appRoute, prefix, option.path());
    }
    return withinMount(appRoute, option.path());
  }

  /**
   * An entry's path below its group ({@code prefix}) and relative to the app — the one spelling the
   * wire carries ({@code route} = the app's route + this path). An entry may be authored
   * mount-relative ({@code /home}), absolute with the app's own route ({@code /codeapp/home}, the
   * natural spelling in a code-authored {@code AppShell}) or already under its group ({@code
   * /reports/sales} in a {@code /reports} group): each resolves ONCE, as {@code
   * MountPrefixedRoutes} does for a request route. Prepending blindly made {@code
   * /codeapp/codeapp/home}.
   *
   * <p>"Under its group" means strictly below it: an entry spelled exactly like its group ({@code
   * /users} in a {@code /users} group — a {@code @Menu} field named like the menu that holds it) is
   * a child that happens to share the name, and goes to {@code /users/users}. Keeping it as {@code
   * /users} gave it the group's own route: the leaf never reached its screen, and since every route
   * of the group starts with it, it was shown selected on all of them.
   */
  static String relative(String appRoute, String prefix, String path) {
    var own = withinMount(appRoute, path);
    if (prefix == null || prefix.isEmpty() || "/".equals(prefix)) {
      return prepend("", own);
    }
    if (own.startsWith(prefix + "/")) {
      return own;
    }
    return prepend(prefix, own);
  }

  /** The path without the app's own route in front, when it carries it. */
  private static String withinMount(String appRoute, String path) {
    if (path == null
        || appRoute == null
        || appRoute.isEmpty()
        || "/".equals(appRoute)
        || !path.startsWith(appRoute)) {
      return path;
    }
    if (path.length() == appRoute.length()) {
      return "/";
    }
    return path.charAt(appRoute.length()) == '/' ? path.substring(appRoute.length()) : path;
  }

  public static String prepend(String appRoute, String path) {
    var prefix = appRoute.endsWith("/") ? appRoute.substring(0, appRoute.length() - 1) : appRoute;
    var suffix = path.startsWith("/") ? path.substring(1) : path;
    return prefix + "/" + suffix;
  }
}
