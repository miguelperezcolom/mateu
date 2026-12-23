package io.mateu.core.domain.out.componentmapper;

import static io.mateu.core.domain.Authorizer.isAuthorized;
import static io.mateu.core.domain.BasicTypeChecker.isBasic;
import static io.mateu.core.domain.out.componentmapper.AppMetadataExtractor.getLabel;
import static io.mateu.core.infra.reflection.read.AllFieldsProvider.getAllFields;
import static io.mateu.core.infra.reflection.read.ValueProvider.getValue;
import static io.mateu.core.infra.reflection.read.ValueProvider.getValueOrNewInstance;
import static io.mateu.uidl.Humanizer.toKebabCase;

import io.mateu.core.domain.AudienceGate;
import io.mateu.core.infra.reflection.MetaAnnotations;
import io.mateu.uidl.annotations.Audience;
import io.mateu.uidl.annotations.EyesOnly;
import io.mateu.uidl.data.ContentLink;
import io.mateu.uidl.data.FieldLink;
import io.mateu.uidl.data.Menu;
import io.mateu.uidl.data.MethodLink;
import io.mateu.uidl.data.RemoteMenu;
import io.mateu.uidl.data.RouteLink;
import io.mateu.uidl.data.Rule;
import io.mateu.uidl.data.RuleLink;
import io.mateu.uidl.interfaces.Actionable;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.MenuSupplier;
import io.mateu.uidl.interfaces.Submenu;
import java.lang.reflect.Field;
import java.lang.reflect.Method;
import java.net.URI;
import java.util.List;

public final class MenuEntryMapper {

  /**
   * The menu of an app at {@code home}, as this request gets it: its annotations' and its code's.
   */
  public static java.util.Collection<? extends Actionable> menuOf(
      String home, Object app, HttpRequest httpRequest) {
    if (app instanceof io.mateu.uidl.fluent.AppSupplier supplier) {
      return supplier.getApp(httpRequest).menu();
    }
    return AppMenuBuilder.getMenu(home, app, home, httpRequest);
  }

  static Actionable mapToMenu(
      String appRoute, Method method, Object instance, String route, HttpRequest httpRequest) {
    // The path is RELATIVE to the app, like a field entry's ("/" + name): the menu builder prepends
    // the app's route to every path (AppMenuDtoBuilder.getPath), so carrying it here as well
    // doubled the mount on a non-root app (/x/x/m) and the entry answered "Page not found".
    return new MethodLink(
        "/" + method.getName(), getLabel(method), instance.getClass(), method.getName());
  }

  static Actionable mapToMenu(
      String appRoute, Field field, Object instance, String route, HttpRequest httpRequest) {
    var entry = presented(mapFieldToMenu(appRoute, field, instance, route, httpRequest), field);
    // @Hidden on any @Menu field: out of the menu, its route still resolving — a page reached from
    // a button, a section reached from a header widget.
    return MetaAnnotations.isPresent(field, io.mateu.uidl.annotations.Hidden.class)
        ? hidden(entry)
        : entry;
  }

  /**
   * The card look of an entry: {@code @Menu(display = cards)} on a group, {@code @Menu(image)} and
   * {@code @Icon} on an entry shown as a card. Untouched (null presentation) when none is declared,
   * so a plain menu travels exactly as before.
   */
  static Actionable presented(Actionable entry, Field field) {
    var menu = MetaAnnotations.find(field, io.mateu.uidl.annotations.Menu.class);
    var icon = MetaAnnotations.find(field, io.mateu.uidl.annotations.Icon.class);
    var display =
        menu != null && menu.display() == io.mateu.uidl.data.MenuDisplay.cards
            ? io.mateu.uidl.data.MenuDisplay.cards
            : null;
    var image = menu != null && !menu.image().isBlank() ? menu.image() : null;
    var iconName = icon != null ? icon.value().iconName : null;
    if (display == null && image == null && iconName == null) return entry;
    var presentation = new io.mateu.uidl.data.MenuPresentation(display, iconName, image);
    if (entry instanceof Menu m) return m.withPresentation(presentation);
    if (entry instanceof FieldLink f) return f.withPresentation(presentation);
    if (entry instanceof RouteLink r) return r.withPresentation(presentation);
    return entry;
  }

  static Actionable hidden(Actionable entry) {
    if (entry instanceof RemoteMenu remoteMenu) return remoteMenu.withHidden(true);
    if (entry instanceof Menu menu) return menu.withHidden(true);
    if (entry instanceof FieldLink fieldLink) return fieldLink.withHidden(true);
    if (entry instanceof RouteLink routeLink) return routeLink.withHidden(true);
    if (entry instanceof MethodLink methodLink) return methodLink.withHidden(true);
    if (entry instanceof ContentLink contentLink) return contentLink.withHidden(true);
    if (entry instanceof RuleLink ruleLink) return ruleLink.withHidden(true);
    return entry;
  }

  /**
   * Whether a {@code @Menu} String/URI value is an in-app route ({@code /count/cold-room}): it
   * becomes the entry's path too — the menu builder recognises an entry whose path IS its route and
   * keeps it as written. An external URL, a protocol-relative one or a route with a query keep
   * being addressed by the field.
   */
  static boolean namesItsRoute(String uri) {
    return uri.startsWith("/") && !uri.startsWith("//") && !uri.contains("?") && uri.length() > 1;
  }

  /**
   * Whether a menu entry is a route-typed {@code @Menu} String/URI mapped here: its path IS its
   * route ({@link #namesItsRoute}), so the menu and the section index address it by that route —
   * whatever group it sits in — instead of composing a path under the group.
   */
  public static boolean isAddressedByItsRoute(io.mateu.uidl.interfaces.Actionable option) {
    return option instanceof RouteLink link
        && link.path() != null
        && link.path().equals(link.route())
        && link.serverSideType() != null
        && namesItsRoute(link.path());
  }

  /**
   * The field-name address a route-typed entry had before 3.0.1 ({@code /countColdRoom} for
   * {@code @Menu String countColdRoom = "/count/cold-room"}), kept as an ALIAS so bookmarks and
   * links made with it still open the screen. Keyed by the class declaring the field + the route;
   * filled when the menu is built (every request builds it before resolving), bounded because the
   * keys come from code.
   */
  private static final java.util.Map<String, String> FIELD_ALIASES =
      new java.util.concurrent.ConcurrentHashMap<>();

  private static final int MAX_FIELD_ALIASES = 10_000;

  private static String aliasKey(String serverSideType, String route) {
    return serverSideType + "|" + route;
  }

  private static void rememberAlias(Object instance, String route, Field field) {
    if (instance == null || FIELD_ALIASES.size() >= MAX_FIELD_ALIASES) {
      return;
    }
    FIELD_ALIASES.put(aliasKey(instance.getClass().getName(), route), "/" + field.getName());
  }

  /**
   * Whether {@code token} ({@code /countColdRoom}) is the old field-name address of a route-typed
   * entry ({@link #isAddressedByItsRoute}).
   */
  public static boolean isFieldAliasOf(io.mateu.uidl.interfaces.Actionable option, String token) {
    return isAddressedByItsRoute(option)
        && token != null
        && token.equals(
            FIELD_ALIASES.get(aliasKey(((RouteLink) option).serverSideType(), option.path())));
  }

  private static Actionable mapFieldToMenu(
      String appRoute, Field field, Object instance, String route, HttpRequest httpRequest) {
    if ("/".equals(appRoute)) {
      appRoute = "";
    }
    var menuAnnotation = MetaAnnotations.find(field, io.mateu.uidl.annotations.Menu.class);
    var description =
        (menuAnnotation != null && !menuAnnotation.description().isBlank())
            ? menuAnnotation.description()
            : null;
    if (Actionable.class.isAssignableFrom(field.getType())) {
      return ActionableCompleter.completeActionable(appRoute, field, instance);
    }
    if (String.class.equals(field.getType())) {
      var uri = (String) getValue(field, instance);
      if (uri != null && namesItsRoute(uri)) {
        rememberAlias(instance, uri, field);
      }
      if (uri != null) {
        // a route-typed entry is addressed by ITS route: the browser shows /count/cold-room, not
        // the field's name (/countColdRoom) — the screen already came from the route
        return new RouteLink(uri, getLabel(field))
            .withPath(namesItsRoute(uri) ? uri : "/" + field.getName())
            .withServerSideType(instance.getClass().getName())
            .withConsumedRoute(appRoute)
            .withDescription(description);
      }
      return new RouteLink(appRoute + "/" + toKebabCase(field.getName()), getLabel(field))
          .withPath("/" + field.getName())
          .withServerSideType(instance.getClass().getName())
          .withConsumedRoute(appRoute)
          .withDescription(description);
    }
    if (URI.class.equals(field.getType())) {
      var uri = (URI) getValue(field, instance);
      if (uri != null && namesItsRoute(uri.toString())) {
        rememberAlias(instance, uri.toString(), field);
      }
      if (uri != null) {
        return new RouteLink(uri.toString(), getLabel(field))
            .withPath(namesItsRoute(uri.toString()) ? uri.toString() : "/" + field.getName())
            .withDescription(description);
      }
      return new RouteLink(appRoute + "/" + toKebabCase(field.getName()), getLabel(field))
          .withPath("/" + field.getName())
          .withDescription(description);
    }
    // A leaf that RUNS client-side rules instead of navigating: a @Menu field typed Rule or
    // List<Rule>. The other leaf primitive (a route) is every branch around this one.
    if (Rule.class.equals(field.getType())) {
      var rule = (Rule) getValue(field, instance);
      return new RuleLink(getLabel(field), rule == null ? List.of() : List.of(rule))
          .withPath("/" + toKebabCase(field.getName()))
          .withDescription(description);
    }
    if (List.class.isAssignableFrom(field.getType())
        && getValue(field, instance) instanceof List<?> list
        && !list.isEmpty()
        && list.stream().allMatch(element -> element instanceof Rule)) {
      @SuppressWarnings("unchecked")
      var rules = (List<Rule>) list;
      return new RuleLink(getLabel(field), rules)
          .withPath("/" + toKebabCase(field.getName()))
          .withDescription(description);
    }
    if (Submenu.class.isAssignableFrom(field.getType())) {
      return new Menu(
              "/" + field.getName(),
              getLabel(field),
              AppMenuBuilder.getActionables(
                  appRoute,
                  getValueOrNewInstance(field, instance, httpRequest),
                  route,
                  httpRequest))
          .withDescription(description);
    }
    if (MenuSupplier.class.isAssignableFrom(field.getType())) {
      var menuSupplier = (MenuSupplier) getValue(field, instance);
      return new Menu(
              "/" + field.getName(),
              getLabel(field),
              completeActionables(appRoute, menuSupplier.menu(httpRequest)))
          .withDescription(description);
    }
    if (!isBasic(field.getType())) {
      if (getAllFields(field.getType()).stream()
          .anyMatch(
              childField ->
                  MetaAnnotations.isPresent(childField, io.mateu.uidl.annotations.Menu.class)
                      && isAuthorized(MetaAnnotations.find(childField, EyesOnly.class), httpRequest)
                      && AudienceGate.visible(
                          MetaAnnotations.find(childField, Audience.class), httpRequest))) {
        return new Menu(
                "/" + field.getName(),
                getLabel(field),
                AppMenuBuilder.getActionables(
                    appRoute,
                    getValueOrNewInstance(field, instance, httpRequest),
                    route,
                    httpRequest))
            .withDescription(description);
      }
    }
    return new FieldLink(
            "/" + field.getName(), getLabel(field), instance.getClass(), field.getName())
        .withDescription(description);
  }

  static List<Actionable> completeActionables(String appRoute, List<Actionable> menu) {
    return ActionableCompleter.completeActionables(appRoute, menu);
  }
}
