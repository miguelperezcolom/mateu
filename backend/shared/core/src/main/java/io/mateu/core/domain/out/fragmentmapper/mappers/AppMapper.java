package io.mateu.core.domain.out.fragmentmapper.mappers;

import static io.mateu.core.domain.out.componentmapper.HomeRouteResolver.getSelectedOption;
import static io.mateu.core.domain.out.fragmentmapper.AppMappingUtils.totalMenuOptions;
import static io.mateu.core.domain.out.fragmentmapper.ComponentToFragmentDtoMapper.mapComponentToDto;
import static io.mateu.core.domain.out.fragmentmapper.mappers.AppHomeRouteResolver.*;
import static io.mateu.core.domain.out.fragmentmapper.mappers.AppMenuDtoBuilder.buildMenu;
import static io.mateu.core.infra.reflection.ClassLoaders.forName;

import io.mateu.core.domain.out.componentmapper.AppVariants;
import io.mateu.core.infra.reflection.MetaAnnotations;
import io.mateu.core.infra.security.UserProfiles;
import io.mateu.dtos.*;
import io.mateu.dtos.UserProfileDto;
import io.mateu.uidl.Capabilities;
import io.mateu.uidl.annotations.AI;
import io.mateu.uidl.annotations.Fab;
import io.mateu.uidl.fluent.AppShell;
import io.mateu.uidl.fluent.AppVariant;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.interfaces.ComponentTreeSupplier;
import io.mateu.uidl.interfaces.HttpRequest;
import java.lang.reflect.Method;
import java.util.Arrays;
import java.util.Comparator;
import java.util.List;
import java.util.UUID;

public final class AppMapper {

  public static ClientSideComponentDto mapAppToDto(
      ComponentTreeSupplier componentSupplier,
      AppShell app,
      String baseUrl,
      String route,
      String consumedRoute,
      String initiatorComponentId,
      HttpRequest httpRequest) {
    if (componentSupplier != null && app.serverSideType() == null) {
      app = app.withServerSideType(componentSupplier.getClass().getName());
    }
    String appRoute = (String) httpRequest.getAttribute("resolvedRoute");
    if (appRoute == null) {
      appRoute = "";
    }
    if (appRoute.startsWith(baseUrl)) {
      appRoute = appRoute.substring(baseUrl.length());
    }
    var appRouteForMenu = appRoute;
    io.mateu.core.application.runaction.YamlUidlLoader.heardMenu(
        app.serverSideType(), app.menu(), httpRequest);
    var menu = buildMenu(app, route, appRouteForMenu, baseUrl, httpRequest);
    app = withFirstMenuItemAsHome(app, menu);
    var selectedOption = getSelectedOption(appRoute, route, app.menu(), httpRequest);
    var appDto =
        AppDto.builder()
            .favicon(app.favicon())
            .title(app.title())
            .subtitle(app.subtitle())
            .layout(AppLayoutDto.valueOf(app.layout().name()))
            .logo(app.logo())
            .route(app.route())
            .rootRoute(appRoute)
            .variant(toDto(AppVariants.resolve(app.variant(), app.menu())))
            .homeRoute(getHomeRoute(app, route, appRouteForMenu, httpRequest, selectedOption))
            .homeConsumedRoute(
                getHomeConsumedRoute(app, route, appRouteForMenu, httpRequest, selectedOption))
            .homeBaseUrl(getHomeBaseUrl(app, route, appRouteForMenu, httpRequest, selectedOption))
            .homeServerSideType(
                getHomeServerSideType(app, route, appRouteForMenu, httpRequest, selectedOption))
            .homeUriPrefix(
                getHomeUriPrefix(app, route, appRouteForMenu, httpRequest, selectedOption))
            .serverSideType(
                getAppServerSideType(
                    componentSupplier, app, route, appRouteForMenu, httpRequest, selectedOption))
            .restSources(RestSourceCatalogMapper.mapCatalogue())
            .mockSources(
                io.mateu.core.application.runaction.SampleSources.enabled() ? Boolean.TRUE : null)
            .components(ComponentCatalogMapper.mapCatalogue(baseUrl, route, httpRequest))
            .appDataSource(
                httpRequest.getAttribute("_routeAppData")
                        instanceof io.mateu.uidl.data.RestDataSource appData
                    ? FieldMapper.mapRestDataSource(appData)
                    : null)
            .menu(menu)
            .totalMenuOptions(totalMenuOptions(menu))
            .drawerClosed(app.drawerClosed())
            .style(app.style())
            .cssClasses(app.cssClasses())
            .home(null)
            .sseUrl(getSseUrl(app))
            .mcpUrl(getMcpUrl(app))
            .uploadUrl(getUploadUrl(app))
            .followLabel(getFollowLabel(app))
            .followingLabel(getFollowingLabel(app))
            .conversationsUrl(trimmedOrNull(aiOf(app).conversations()))
            .fabs(getAppFabs(app, httpRequest))
            .themeToggle(getThemeToggle(app))
            .contextSelectors(getContextSelectors(app, httpRequest))
            .contextActions(getContextActions(app, httpRequest, appRouteForMenu))
            .notificationsEnabled(isNotificationsEnabled(app))
            .globalSearchEnabled(isGlobalSearchEnabled(app))
            .commandCenterEnabled(getCommandCenter(app))
            .chromeless(getChromeless(app))
            .accessKeys(getAccessKeys(app))
            .mobileQr(getMobileQr(app))
            .noBreadcrumbs(getNoBreadcrumbs(app) || backLinkParent(app))
            .backRoute(backLinkParent(app) ? parentLink(appRoute, httpRequest)[0] : null)
            .backLabel(backLinkParent(app) ? parentLink(appRoute, httpRequest)[1] : null)
            .askLabel(appAnnotationValue(app, io.mateu.uidl.annotations.App::askLabel))
            .askIcon(appAnnotationValue(app, io.mateu.uidl.annotations.App::askIcon))
            .accentColor(getAccentColor(app))
            .pageWidth(getPageWidth(app))
            .density(getDensity(app))
            .densityToggle(getDensityToggle(app))
            .requiredCapabilities(getRequiredCapabilities(app, httpRequest))
            .locale(getLocale(httpRequest))
            .actions(mapShellActions(app, httpRequest))
            .actionCatalogue(ActionCatalogMapper.mapCatalogue(httpRequest))
            .shortcuts(AppShellExtrasMapper.shortcuts(app, appRouteForMenu))
            .headerValues(AppShellExtrasMapper.headerValues(app, httpRequest))
            .liveUpdates(AppShellExtrasMapper.liveUpdates(app))
            .agentPush(io.mateu.core.application.agentpush.AgentPush.enabled())
            .osNotifications(AppShellExtrasMapper.osNotifications(app))
            .pushNotifications(
                AppShellExtrasMapper.osNotifications(app)
                    && io.mateu.core.application.push.Push.available())
            .presence(AppShellExtrasMapper.presence(app))
            .webMcp(AppShellExtrasMapper.webMcp(app))
            .savedViewsOnServer(io.mateu.core.infra.savedviews.SavedViews.onServer(httpRequest))
            .defaultColorScheme(getDefaultColorScheme(app))
            .user(signedInUser(httpRequest))
            .offline(
                io.mateu.core.infra.offline.OfflineActionRunner.anyHeldBy(
                    app.serverSideType(), baseUrl, httpRequest))
            .idleSession(AppShellExtrasMapper.idleSession(app))
            .notificationsSource(
                app.notifications() != null
                    ? FieldMapper.mapRestDataSource(app.notifications().source())
                    : null)
            .notificationsReadSource(
                app.notifications() != null
                    ? FieldMapper.mapRestDataSource(app.notifications().markRead())
                    : null)
            .globalSearchSource(
                app.globalSearch() != null
                    ? FieldMapper.mapRestDataSource(app.globalSearch().source())
                    : null)
            .build();
    return new ClientSideComponentDto(
        appDto,
        app.clientSideComponentId() != null
            ? app.clientSideComponentId()
            : UUID.randomUUID().toString(),
        mapWidgets(app.widgets(), baseUrl, route, consumedRoute, initiatorComponentId, httpRequest),
        app.style(),
        app.cssClasses(),
        null);
  }

  /** The variant on the wire (the wire enum still accepts the old misspelling on read). */
  static AppVariantDto toDto(AppVariant variant) {
    if (variant == null) return null;
    return AppVariantDto.valueOf(variant.name());
  }

  private static List<FabDto> getAppFabs(AppShell app, HttpRequest httpRequest) {
    if (app.serverSideType() == null) return List.of();
    var appClass = forName(app.serverSideType());
    return Arrays.stream(appClass.getMethods())
        .filter(method -> MetaAnnotations.isPresent(method, Fab.class))
        .filter(method -> io.mateu.core.domain.Authorizer.isVisible(method, httpRequest))
        .sorted(Comparator.comparingInt(method -> MetaAnnotations.find(method, Fab.class).order()))
        .map(AppMapper::toFabDto)
        .toList();
  }

  private static FabDto toFabDto(Method method) {
    var ann = MetaAnnotations.find(method, Fab.class);
    // the FAB's own label first (it was ignored), then @Label, then the method name
    var label = translatedFabLabel(method, ann);
    return FabDto.builder()
        .id(method.getName())
        .label(label)
        .icon(ann.icon())
        .actionId(method.getName())
        .buttonStyle(ann.buttonStyle().name())
        .build();
  }

  private static String translatedFabLabel(Method method, Fab ann) {
    return io.mateu.core.domain.out.componentmapper.TranslatorContext.translate(
        fabLabel(method, ann));
  }

  private static String fabLabel(Method method, Fab ann) {
    return !ann.label().isBlank()
        ? ann.label()
        : MetaAnnotations.isPresent(method, io.mateu.uidl.annotations.Label.class)
            ? MetaAnnotations.find(method, io.mateu.uidl.annotations.Label.class).value()
            : io.mateu.uidl.Humanizer.toUpperCaseFirst(method.getName());
  }

  /**
   * Header action buttons, next to the context selectors: the app class implements {@link
   * io.mateu.uidl.interfaces.AppActionsSupplier} and decides per request which actions exist
   * (visibility follows server-side state). Each actionId dispatches like a {@code @Fab}: the app
   * class method with that name runs.
   */
  /** The header's user menu: the signed-in user, or null for an anonymous caller. */
  private static UserProfileDto signedInUser(HttpRequest httpRequest) {
    return UserProfiles.of(httpRequest)
        .map(p -> new UserProfileDto(p.name(), p.email(), p.picture()))
        .orElse(null);
  }

  private static List<AppHeaderActionDto> getContextActions(AppShell app, HttpRequest httpRequest) {
    return getContextActions(app, httpRequest, "");
  }

  /**
   * The shell's own header actions (YAML {@code headerActions:}), their routes made absolute like
   * the menu's, then the ones an {@code AppActionsSupplier} app class adds.
   */
  private static List<AppHeaderActionDto> getContextActions(
      AppShell app, HttpRequest httpRequest, String appRoute) {
    var declared =
        app.headerActions().stream()
            .map(action -> withAbsoluteRoutes(mapHeaderAction(action), appRoute))
            .toList();
    var supplied = getSuppliedContextActions(app, httpRequest);
    if (declared.isEmpty()) return supplied;
    if (supplied.isEmpty()) return declared;
    var all = new java.util.ArrayList<AppHeaderActionDto>(declared);
    all.addAll(supplied);
    return all;
  }

  /** The header actions an {@code AppActionsSupplier} app class adds for this request. */
  private static List<AppHeaderActionDto> getSuppliedContextActions(
      AppShell app, HttpRequest httpRequest) {
    if (app.serverSideType() == null) return List.of();
    var appClass = forName(app.serverSideType());
    if (!io.mateu.uidl.interfaces.AppActionsSupplier.class.isAssignableFrom(appClass)) {
      return List.of();
    }
    var supplier =
        (io.mateu.uidl.interfaces.AppActionsSupplier)
            io.mateu.uidl.di.MateuBeanProvider.getSingletonBean(
                    io.mateu.uidl.interfaces.InstanceFactory.class)
                .newInstance(appClass, java.util.Map.of(), httpRequest);
    var actions = supplier.appActions(httpRequest);
    if (actions == null) return List.of();
    return actions.stream().map(AppMapper::mapHeaderAction).toList();
  }

  /**
   * The UI language: what the app's {@link io.mateu.uidl.interfaces.Translator} says, else the
   * app's pinned {@code mateu.locale}.
   */
  static String getLocale(HttpRequest httpRequest) {
    String tag = null;
    try {
      var translator =
          io.mateu.uidl.di.MateuBeanProvider.getSingletonBean(
              io.mateu.uidl.interfaces.Translator.class);
      tag = translator != null ? translator.locale(httpRequest) : null;
    } catch (RuntimeException noTranslator) {
      // no translator: the setting, if any
    }
    return tag != null && !tag.isBlank() ? tag : io.mateu.core.infra.ConfiguredLocale.tag();
  }

  /**
   * The bell renders when the app class implements {@link
   * io.mateu.uidl.interfaces.NotificationsSupplier}.
   */
  private static boolean isNotificationsEnabled(AppShell app) {
    if (app.notifications() != null && app.notifications().source() != null) {
      return true;
    }
    if (AppShellExtrasMapper.inbox(app)) {
      return true;
    }
    if (app.serverSideType() == null) {
      return false;
    }
    return io.mateu.uidl.interfaces.NotificationsSupplier.class.isAssignableFrom(
        forName(app.serverSideType()));
  }

  /** The ⌘K palette searches data too when the app class implements GlobalSearchSupplier. */
  private static boolean isGlobalSearchEnabled(AppShell app) {
    if (app.globalSearch() != null && app.globalSearch().source() != null) {
      return true;
    }
    if (app.serverSideType() == null) {
      return false;
    }
    return io.mateu.uidl.interfaces.GlobalSearchSupplier.class.isAssignableFrom(
        forName(app.serverSideType()));
  }

  private static AppHeaderActionDto withAbsoluteRoutes(AppHeaderActionDto action, String appRoute) {
    return action.toBuilder()
        .route(
            action.route() == null
                ? null
                : AppShellExtrasMapper.absolute(appRoute == null ? "" : appRoute, action.route()))
        .children(
            action.children() == null
                ? null
                : action.children().stream().map(c -> withAbsoluteRoutes(c, appRoute)).toList())
        .build();
  }

  private static AppHeaderActionDto mapHeaderAction(io.mateu.uidl.data.AppHeaderAction action) {
    return AppHeaderActionDto.builder()
        .actionId(action.actionId())
        .label(action.label())
        .icon(action.icon())
        .route(action.route() != null && !action.route().isBlank() ? action.route() : null)
        .children(
            action.children() == null
                ? null
                : action.children().stream().map(AppMapper::mapHeaderAction).toList())
        .section(blankToNull(action.section()))
        .separatorBefore(action.separatorBefore())
        .disabled(action.disabled())
        .disabledReason(blankToNull(action.disabledReason()))
        .confirm(blankToNull(action.confirm()))
        .enabledWhen(blankToNull(action.enabledWhen()))
        .visibleWhen(blankToNull(action.visibleWhen()))
        .build();
  }

  /**
   * Application-level context selectors: {@code @AppContext} fields of the app class. The field's
   * type provides the choices — an enum's constants, or a {@code LookupOptionsSupplier} searched
   * with an empty text (first page). The selected value lives in the app state under the field's
   * name; see {@code HttpRequest.appContext(String)}.
   */
  private static List<AppContextSelectorDto> getContextSelectors(
      AppShell app, HttpRequest httpRequest) {
    var selectors = new java.util.ArrayList<AppContextSelectorDto>();
    // the shell's own pickers (YAML `contextSelectors:` / AppShell in code) first
    for (var selector : app.contextSelectors()) {
      if (selector == null || selector.fieldName() == null || selector.fieldName().isBlank()) {
        continue;
      }
      selectors.add(
          AppContextSelectorDto.builder()
              .fieldName(selector.fieldName())
              .label(
                  selector.label() != null && !selector.label().isBlank()
                      ? selector.label()
                      : io.mateu.uidl.Humanizer.toUpperCaseFirst(selector.fieldName()))
              .options(
                  selector.options().stream()
                      .map(one -> FieldMapper.mapOption(one, httpRequest))
                      .toList())
              .optionsSource(FieldMapper.mapRestDataSource(selector.optionsSource()))
              .defaultValue(selector.defaultValue())
              .build());
    }
    if (app.serverSideType() == null) return selectors;
    var appClass = forName(app.serverSideType());
    for (var field : appClass.getDeclaredFields()) {
      if (!MetaAnnotations.isPresent(field, io.mateu.uidl.annotations.AppContext.class)
          || !io.mateu.core.domain.Authorizer.isVisible(field, httpRequest)) {
        continue;
      }
      var annotation = MetaAnnotations.find(field, io.mateu.uidl.annotations.AppContext.class);
      var label =
          !annotation.label().isEmpty()
              ? annotation.label()
              : io.mateu.uidl.Humanizer.toUpperCaseFirst(field.getName());
      selectors.add(
          AppContextSelectorDto.builder()
              .fieldName(field.getName())
              .label(label)
              .options(getContextOptions(field, httpRequest))
              .defaultValue(annotation.defaultValue().isEmpty() ? null : annotation.defaultValue())
              .build());
    }
    return selectors;
  }

  private static List<OptionDto> getContextOptions(
      java.lang.reflect.Field field, HttpRequest httpRequest) {
    if (field.getType().isEnum()) {
      return Arrays.stream(field.getType().getEnumConstants())
          .map(
              constant ->
                  new OptionDto(
                      ((Enum<?>) constant).name(),
                      io.mateu.core.domain.out.componentmapper.FieldMetadataExtractor.enumLabel(
                          constant),
                      null,
                      null,
                      null,
                      null))
          .toList();
    }
    if (io.mateu.uidl.interfaces.LookupOptionsSupplier.class.isAssignableFrom(field.getType())) {
      var supplier =
          (io.mateu.uidl.interfaces.LookupOptionsSupplier)
              io.mateu.uidl.di.MateuBeanProvider.getSingletonBean(
                      io.mateu.uidl.interfaces.InstanceFactory.class)
                  .newInstance(field.getType(), java.util.Map.of(), httpRequest);
      var listing =
          supplier.search(
              field.getName(), "", new io.mateu.uidl.data.Pageable(0, 100, List.of()), httpRequest);
      if (listing == null || listing.page() == null) return List.of();
      return listing.page().content().stream()
          .map(
              option ->
                  new OptionDto(
                      option.value(),
                      option.label(),
                      option.description(),
                      option.image(),
                      option.imageStyle(),
                      option.icon()))
          .toList();
    }
    return List.of();
  }

  /**
   * The capability tokens this app requires from its host renderer: the app-scoped features it
   * actually declares (derived, so the developer never re-states what the model already says) plus
   * whatever {@code @App(requires = {...})} adds. The host compares these against what it PROVIDES
   * and reports the difference — compatibility by capability, not by version. Sorted + deduped so
   * the wire and any hash are stable.
   */
  private static List<String> getRequiredCapabilities(AppShell app, HttpRequest httpRequest) {
    var caps = new java.util.TreeSet<String>();
    if (notBlank(getSseUrl(app))) {
      caps.add(Capabilities.SSE);
    }
    if (httpRequest.getAttribute("_routeAppData") instanceof io.mateu.uidl.data.RestDataSource) {
      caps.add(Capabilities.APP_DATA);
    }
    if (!RestSourceCatalogMapper.mapCatalogue().isEmpty()) {
      caps.add(Capabilities.REST_SOURCES);
    }
    if (getCommandCenter(app)) {
      caps.add(Capabilities.COMMAND_CENTER);
    }
    if (isGlobalSearchEnabled(app)) {
      caps.add(Capabilities.GLOBAL_SEARCH);
    }
    if (isNotificationsEnabled(app)) {
      caps.add(Capabilities.NOTIFICATIONS);
    }
    if (!getContextSelectors(app, httpRequest).isEmpty()) {
      caps.add(Capabilities.CONTEXT_SELECTORS);
    }
    if (!getContextActions(app, httpRequest).isEmpty()) {
      caps.add(Capabilities.HEADER_ACTIONS);
    }
    if (app.serverSideType() != null) {
      var appClass = forName(app.serverSideType());
      if (MetaAnnotations.isPresent(appClass, io.mateu.uidl.annotations.App.class)) {
        for (var token :
            MetaAnnotations.find(appClass, io.mateu.uidl.annotations.App.class).requires()) {
          if (notBlank(token)) {
            caps.add(token.trim());
          }
        }
      }
    }
    return new java.util.ArrayList<>(caps);
  }

  private static String getAccentColor(AppShell app) {
    return notBlank(app.accentColor())
        ? app.accentColor().trim()
        : appAnnotationValue(app, io.mateu.uidl.annotations.App::accentColor);
  }

  /**
   * The app's default page width as a wire name: the shell's own value ({@code AppShell.pageWidth},
   * a data-authored shell) wins over {@code @App(pageWidth)}; {@code AUTO}/absent = null.
   */
  static String getPageWidth(AppShell app) {
    var own = app.pageWidth();
    if (own != null && own != io.mateu.uidl.annotations.PageWidthStyle.AUTO) {
      return io.mateu.core.domain.out.componentmapper.PageWidthResolver.toWireName(own);
    }
    if (app.serverSideType() == null) return null;
    try {
      var annotation =
          MetaAnnotations.find(forName(app.serverSideType()), io.mateu.uidl.annotations.App.class);
      return annotation == null
          ? null
          : io.mateu.core.domain.out.componentmapper.PageWidthResolver.toWireName(
              annotation.pageWidth());
    } catch (Throwable t) {
      return null;
    }
  }

  private static boolean notBlank(String s) {
    return s != null && !s.isBlank();
  }

  /**
   * The shell's declared actions, each flow lowered to wire commands by the same mapper a page's
   * actions go through — so a menu leaf running one needs no server round-trip.
   */
  private static List<ActionDto> mapShellActions(AppShell app, HttpRequest httpRequest) {
    if (app.actions() == null || app.actions().isEmpty()) return List.of();
    return app.actions().stream().map(one -> ActionDtoMapper.mapAction(one, httpRequest)).toList();
  }

  /**
   * The scheme the app opens in until the user flips the toggle: the shell's own value, else
   * {@code @App(defaultColorScheme)}; {@code "light"} / {@code "dark"}, null for the device's.
   */
  static String getDefaultColorScheme(AppShell app) {
    var scheme = app.defaultColorScheme();
    if (scheme == null && app.serverSideType() != null) {
      var appClass = forName(app.serverSideType());
      if (appClass != null
          && MetaAnnotations.isPresent(appClass, io.mateu.uidl.annotations.App.class)) {
        scheme =
            MetaAnnotations.find(appClass, io.mateu.uidl.annotations.App.class)
                .defaultColorScheme();
      }
    }
    return io.mateu.core.infra.ColorSchemes.wireValue(scheme);
  }

  /**
   * The app's density as a wire name: {@code "compact"}, {@code "dense"}, or null for the ordinary
   * density. The shell's own value ({@code AppShell.density}) wins over {@code @App(density)}.
   */
  static String getDensity(AppShell app) {
    var density = app.density();
    if (density == null && app.serverSideType() != null) {
      try {
        var annotation =
            MetaAnnotations.find(
                forName(app.serverSideType()), io.mateu.uidl.annotations.App.class);
        density = annotation != null ? annotation.density() : null;
      } catch (Throwable t) {
        density = null;
      }
    }
    if (density == null) return null;
    return switch (density) {
      case COMPACT -> "compact";
      case DENSE -> "dense";
      case DEFAULT -> null;
    };
  }

  /** The user's density switch: the shell's own value, else {@code @App(densityToggle)}. */
  static boolean getDensityToggle(AppShell app) {
    if (app.densityToggle() != null) return app.densityToggle();
    if (app.serverSideType() == null) return false;
    try {
      var annotation =
          MetaAnnotations.find(forName(app.serverSideType()), io.mateu.uidl.annotations.App.class);
      return annotation != null && annotation.densityToggle();
    } catch (Throwable t) {
      return false;
    }
  }

  private static boolean getThemeToggle(AppShell app) {
    if (app.themeToggle() != null) return app.themeToggle();
    if (app.serverSideType() == null) return false;
    var appClass = forName(app.serverSideType());
    if (MetaAnnotations.isPresent(appClass, io.mateu.uidl.annotations.App.class)) {
      return MetaAnnotations.find(appClass, io.mateu.uidl.annotations.App.class).themeToggle();
    }
    return false;
  }

  /**
   * The command-center FAB shows when {@code @App(commandCenter=true)} — or implied by chromeless.
   */
  private static boolean getNoBreadcrumbs(AppShell app) {
    if (app.serverSideType() == null) return false;
    return MetaAnnotations.isPresent(
        forName(app.serverSideType()), io.mateu.uidl.annotations.NoBreadcrumbs.class);
  }

  /** {@code @App(backLink = PARENT)} on the app's class. */
  static boolean backLinkParent(AppShell app) {
    // A shell that declares its own back link (a data-authored `type: AppShell`) decides.
    if (app.backLink() != null) return app.backLink() == io.mateu.uidl.annotations.BackLink.PARENT;
    if (app.serverSideType() == null) return false;
    try {
      var appClass = forName(app.serverSideType());
      var a = MetaAnnotations.find(appClass, io.mateu.uidl.annotations.App.class);
      return a != null && a.backLink() == io.mateu.uidl.annotations.BackLink.PARENT;
    } catch (Throwable t) {
      return false;
    }
  }

  /**
   * The "← Parent" link of an app at {@code appRoute}: {route, label} of the nearest route above it
   * that resolves to a screen — {@code /customers} (titled "Customers") for {@code /customers/7}.
   * The label is the screen's {@code @Title}, else its last segment humanized. Both null when no
   * route above resolves.
   */
  static String[] parentLink(String appRoute, HttpRequest httpRequest) {
    var cached = httpRequest.getAttribute("_parentLink");
    if (cached instanceof String[] link) {
      return link;
    }
    String[] link = {null, null};
    try {
      var resolver =
          io.mateu.uidl.di.MateuBeanProvider.getSingletonBean(
              io.mateu.core.application.RoutedClassResolver.class);
      var path = io.mateu.core.infra.Slashes.trimTrailing(appRoute);
      while (resolver != null && path.lastIndexOf('/') > 0) {
        path = path.substring(0, path.lastIndexOf('/'));
        var baseUrl = (String) httpRequest.getAttribute("baseUrl");
        var command =
            new io.mateu.core.application.runaction.RunActionCommand(
                baseUrl != null ? baseUrl : "",
                null,
                path,
                null,
                null,
                java.util.Map.of(),
                java.util.Map.of(),
                null,
                httpRequest,
                null,
                null);
        var resolved = resolver.resolve(path, command).orElse(null);
        if (resolved != null && resolved.resolvedClass() != null) {
          var title =
              MetaAnnotations.find(resolved.resolvedClass(), io.mateu.uidl.annotations.Title.class);
          var segment = path.substring(path.lastIndexOf('/') + 1);
          link =
              new String[] {
                path,
                title != null && !title.value().isBlank()
                    ? title.value()
                    : io.mateu.uidl.Humanizer.toUpperCaseFirst(segment.replace('-', ' '))
              };
          break;
        }
      }
    } catch (Throwable t) {
      // no link rather than a broken shell
    }
    httpRequest.setAttribute("_parentLink", link);
    return link;
  }

  private static boolean getCommandCenter(AppShell app) {
    if (app.commandCenter() != null || app.chromeless() != null) {
      return Boolean.TRUE.equals(app.commandCenter()) || Boolean.TRUE.equals(app.chromeless());
    }
    if (app.serverSideType() == null) return false;
    var appClass = forName(app.serverSideType());
    if (MetaAnnotations.isPresent(appClass, io.mateu.uidl.annotations.App.class)) {
      var a = MetaAnnotations.find(appClass, io.mateu.uidl.annotations.App.class);
      return a.commandCenter() || a.chromeless();
    }
    return false;
  }

  /** Access keys mode: {@code @App(accessKeys = true)} on the app class. */
  private static boolean getAccessKeys(AppShell app) {
    if (app.accessKeys() != null) return app.accessKeys();
    if (app.serverSideType() == null) return false;
    var appClass = forName(app.serverSideType());
    if (MetaAnnotations.isPresent(appClass, io.mateu.uidl.annotations.App.class)) {
      return MetaAnnotations.find(appClass, io.mateu.uidl.annotations.App.class).accessKeys();
    }
    return false;
  }

  /** "Open on mobile": {@code @App(mobileQr = true)} on the app class, or the shell's own value. */
  private static boolean getMobileQr(AppShell app) {
    if (app.mobileQr() != null) return app.mobileQr();
    if (app.serverSideType() == null) return false;
    var appClass = forName(app.serverSideType());
    if (MetaAnnotations.isPresent(appClass, io.mateu.uidl.annotations.App.class)) {
      return MetaAnnotations.find(appClass, io.mateu.uidl.annotations.App.class).mobileQr();
    }
    return false;
  }

  /**
   * Chromeless drops the nav chrome; it implies the command center so navigation stays possible.
   */
  private static boolean getChromeless(AppShell app) {
    if (app.chromeless() != null) return app.chromeless();
    if (app.serverSideType() == null) return false;
    var appClass = forName(app.serverSideType());
    if (MetaAnnotations.isPresent(appClass, io.mateu.uidl.annotations.App.class)) {
      return MetaAnnotations.find(appClass, io.mateu.uidl.annotations.App.class).chromeless();
    }
    return false;
  }

  /**
   * A string attribute of the app class's {@code @App}, or null when it is blank or there is no
   * {@code @App} — the renderer then keeps its own default.
   */
  private static String appAnnotationValue(
      AppShell app, java.util.function.Function<io.mateu.uidl.annotations.App, String> attribute) {
    if (app.serverSideType() == null) return null;
    var appClass = forName(app.serverSideType());
    if (!MetaAnnotations.isPresent(appClass, io.mateu.uidl.annotations.App.class)) return null;
    var value =
        attribute.apply(MetaAnnotations.find(appClass, io.mateu.uidl.annotations.App.class));
    return notBlank(value) ? value.trim() : null;
  }

  /** The app's AI chat settings: the shell's own ({@code ai:} in YAML) else {@code @AI}. */
  private static AiSettings aiOf(AppShell app) {
    if (app.ai() != null) {
      var ai = app.ai();
      return new AiSettings(
          ai.sse(),
          ai.mcp(),
          ai.upload(),
          ai.followLabel(),
          ai.followingLabel(),
          ai.conversations());
    }
    if (app.serverSideType() == null) return AiSettings.NONE;
    var appClass = forName(app.serverSideType());
    if (!MetaAnnotations.isPresent(appClass, AI.class)) return AiSettings.NONE;
    var ai = MetaAnnotations.find(appClass, AI.class);
    return new AiSettings(
        ai.sse(), ai.mcp(), ai.upload(), ai.followLabel(), ai.followingLabel(), ai.conversations());
  }

  private record AiSettings(
      String sse,
      String mcp,
      String upload,
      String followLabel,
      String followingLabel,
      String conversations) {
    static final AiSettings NONE = new AiSettings(null, null, null, null, null, null);
  }

  private static String trimmedOrNull(String value) {
    return value == null || value.isBlank() ? null : value.trim();
  }

  private static String getMcpUrl(AppShell app) {
    return trimmedOrNull(aiOf(app).mcp());
  }

  private static String getUploadUrl(AppShell app) {
    return trimmedOrNull(aiOf(app).upload());
  }

  private static String getFollowLabel(AppShell app) {
    return trimmedOrNull(aiOf(app).followLabel());
  }

  private static String getFollowingLabel(AppShell app) {
    return trimmedOrNull(aiOf(app).followingLabel());
  }

  private static String getSseUrl(AppShell app) {
    var ai = aiOf(app);
    if (app.ai() != null) return trimmedOrNull(ai.sse());
    return ai.sse();
  }

  private static List<ComponentDto> mapWidgets(
      List<Component> widgets,
      String baseUrl,
      String route,
      String consumedRoute,
      String initiatorComponentId,
      HttpRequest httpRequest) {
    if (widgets == null) {
      return List.of();
    }
    return widgets.stream()
        .map(
            widget ->
                mapComponentToDto(
                        null,
                        widget,
                        baseUrl,
                        route,
                        consumedRoute,
                        initiatorComponentId,
                        httpRequest)
                    .setSlot("widgets"))
        .toList();
  }

  /**
   * An app that names no home lands on its FIRST MENU ITEM — the documented rule (and what the
   * Redwood shell already did on its own). The wire used to carry the "_no_home_route" sentinel, so
   * the Vaadin shell, React Native and IntelliJ opened an empty page with just the app's title.
   * Only a navigable leaf counts: a rule leaf (runs an action), a remote menu, a separator or a
   * hidden/disabled entry is skipped. An app with no such leaf keeps the sentinel (it draws
   * itself).
   */
  static AppShell withFirstMenuItemAsHome(AppShell app, List<MenuOptionDto> menu) {
    var home = app.homeRoute();
    if (home != null && !home.isBlank() && !home.endsWith("_no_home_route")) {
      return app;
    }
    if (app.homeServerSideType() != null) {
      return app;
    }
    var first = firstNavigableLeaf(menu);
    return first == null ? app : app.withHomeRoute(first);
  }

  static String firstNavigableLeaf(List<MenuOptionDto> menu) {
    if (menu == null) {
      return null;
    }
    for (var option : menu) {
      if (option == null || option.separator() || !option.visible() || option.disabled()) {
        continue;
      }
      if (option.submenus() != null && !option.submenus().isEmpty()) {
        var nested = firstNavigableLeaf(option.submenus());
        if (nested != null) {
          return nested;
        }
        continue;
      }
      if (option.remote()
          || (option.rules() != null && !option.rules().isEmpty())
          || option.route() == null
          || option.route().isBlank()) {
        continue;
      }
      return option.route();
    }
    return null;
  }

  private static String blankToNull(String value) {
    return value == null || value.isBlank() ? null : value;
  }
}
