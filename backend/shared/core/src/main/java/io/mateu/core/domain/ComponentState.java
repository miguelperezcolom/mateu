package io.mateu.core.domain;

import static io.mateu.core.domain.act.FieldCrudActionRunner.getViewModelClass;
import static io.mateu.core.domain.out.fragmentmapper.ComponentToFragmentDtoMapper.mapComponentToDto;
import static io.mateu.core.domain.out.fragmentmapper.mappers.ActionMapper.mapActions;
import static io.mateu.core.domain.out.fragmentmapper.mappers.EmitsMapper.emitsName;
import static io.mateu.core.domain.out.fragmentmapper.mappers.RuleMapper.mapRules;
import static io.mateu.core.domain.out.fragmentmapper.mappers.TriggerMapper.mapTriggers;
import static io.mateu.core.domain.out.fragmentmapper.mappers.ValidationMapper.mapValidations;
import static io.mateu.core.infra.declarative.FormViewModel.toMap;
import static io.mateu.core.infra.declarative.orchestrators.wizard.Wizard.addRowNumber;

import io.mateu.core.domain.out.componentmapper.PageTypeResolver;
import io.mateu.core.domain.out.componentmapper.PageWidthResolver;
import io.mateu.core.domain.out.componentmapper.StaticViewResolver;
import io.mateu.core.domain.out.fragmentmapper.mappers.TreeActionHarvester;
import io.mateu.dtos.ServerSideComponentDto;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.StateSupplier;
import java.util.*;

/**
 * Static helpers for building the {@link ServerSideComponentDto} of a model view and extracting its
 * state — what every mapper and action runner needs, so it lives on the domain side (it used to be
 * reached through the application layer's {@code RunActionUseCase} / {@code ComponentStateHelper},
 * which remain as deprecated delegates).
 */
public final class ComponentState {

  private ComponentState() {}

  /** Records the route the request resolved to ({@code resolvedRoute} attribute). */
  public static void setResolvedRoute(HttpRequest httpRequest, String route) {
    setResolvedRoute(httpRequest, route, true);
  }

  /** Records the resolved route; unless {@code force}, only when none was recorded yet. */
  public static void setResolvedRoute(HttpRequest httpRequest, String route, boolean force) {
    if (force || httpRequest.getAttribute("resolvedRoute") == null) {
      httpRequest.setAttribute("resolvedRoute", route);
    }
  }

  /** Records the path the request resolved to ({@code resolvedPath} attribute). */
  public static void setResolvedPath(HttpRequest httpRequest, String path) {
    httpRequest.setAttribute("resolvedPath", path);
  }

  public static ServerSideComponentDto wrap(
      Component component,
      Object modelView,
      String baseUrl,
      String route,
      String consumedRoute,
      String initiatorComponentId,
      HttpRequest httpRequest) {
    return wrap(
        List.of(component),
        modelView,
        baseUrl,
        route,
        consumedRoute,
        initiatorComponentId,
        httpRequest);
  }

  /**
   * The type name the client will send back for this component.
   *
   * <p>Almost always the model view's own class, but an orchestrator that STANDS IN for another
   * class says so: the capability bridge is built around a listing and cannot be rebuilt from its
   * own name — doing that produced a bridge with nothing behind it, and the listing's first search
   * died with a NullPointerException on the missing target. The name that travels has to be the one
   * the server can turn back into a working instance.
   */
  private static String serverSideTypeOf(Object modelView) {
    var type =
        modelView instanceof io.mateu.uidl.interfaces.ComponentTreeSupplier supplier
            ? supplier.serverSideType()
            : modelView.getClass().getName();
    // the client will name it back: remember that this process handed it out
    io.mateu.core.application.security.WireTypes.emitted(type);
    return type;
  }

  public static ServerSideComponentDto wrap(
      List<Component> components,
      Object modelView,
      String baseUrl,
      String route,
      String consumedRoute,
      String initiatorComponentId,
      HttpRequest httpRequest) {
    // what the business components it is made of hide is not in its state either
    var owner = io.mateu.core.infra.ModelBridge.ownerOf(modelView);
    if (owner != null && httpRequest != null) {
      for (var component : components) {
        hide(
            owner.getClass(),
            io.mateu.core.infra.security.ClientLockedFields.hiddenByPiecesOf(
                component, httpRequest),
            httpRequest);
      }
    }
    var children =
        components.stream()
            .map(
                component ->
                    mapComponentToDto(
                        null,
                        component,
                        baseUrl,
                        route,
                        consumedRoute,
                        initiatorComponentId,
                        httpRequest))
            .toList();
    return new ServerSideComponentDto(
        httpRequest.getAttribute("upstreamComponentId") != null
            ? httpRequest.getAttribute("upstreamComponentId").toString()
            : UUID.randomUUID().toString(),
        serverSideTypeOf(modelView),
        consumedRoute,
        children,
        getState(modelView, httpRequest),
        "width: 100%;",
        "",
        TreeActionHarvester.withLoads(mapActions(modelView, httpRequest), children),
        mapTriggers(modelView, httpRequest),
        mapRules(modelView, httpRequest),
        mapValidations(modelView, route, httpRequest),
        null,
        null,
        false,
        emitsName(modelView),
        PageWidthResolver.wirePageWidth(modelView),
        PageTypeResolver.wirePageType(modelView),
        StaticViewResolver.isStatic(modelView),
        null);
  }

  public static Object getState(Object modelView, HttpRequest httpRequest) {
    if (modelView == null) {
      return null;
    }
    var state =
        (modelView instanceof StateSupplier stateSupplier)
            ? stateSupplier.state(httpRequest)
            : modelView;
    if (!(state instanceof Map<?, ?>)) {
      var newState = toMap(state);
      GeneratedValueInitializer.initialize(
          getViewModelClass(modelView, httpRequest), newState, httpRequest);
      addRowNumber(modelView.getClass(), newState);
      return stripRestricted(state, newState, httpRequest);
    }
    return state;
  }

  /**
   * A field the caller may not see ({@code @EyesOnly}) must not travel in the state either: hiding
   * the input while sending its value in {@code initialData} would leak exactly what the annotation
   * protects — at any depth (a nested form's restricted field too), and the fields a YAML layout
   * bound to this view model hides from the caller ({@code eyesOnly:}).
   */
  public static Object readable(Object source, Map<String, Object> state, HttpRequest httpRequest) {
    return stripRestricted(source, state, httpRequest);
  }

  @SuppressWarnings("unchecked")
  private static Object stripRestricted(Object drawn, Object state, HttpRequest httpRequest) {
    // a page composed for a plain class carries that class's state, under that class's rules
    var source = io.mateu.core.infra.ModelBridge.ownerOf(drawn);
    if (source == null || !(state instanceof Map<?, ?> map)) {
      return state;
    }
    var readable =
        io.mateu.core.domain.FieldAccess.readable(source, (Map<String, Object>) map, httpRequest);
    var hidden = hiddenOf(source, httpRequest);
    if (hidden.isEmpty()) {
      return readable;
    }
    var out = new LinkedHashMap<String, Object>((Map<String, Object>) readable);
    hidden.forEach(id -> withoutHidden(out, id));
    return out.equals(readable) ? readable : out;
  }

  /**
   * {@code state} without the field {@code id} a YAML layout hides, in every spelling the state
   * carries it: the key itself, its flattened {@code id-x} keys, and — for a flattened id ({@code
   * pay-salary}) — the entry inside the nested map ({@code pay: {salary}}) and its own flattened
   * keys. Removing only the exact key left the nested value travelling (GA round 2, J5).
   */
  @SuppressWarnings("unchecked")
  public static void withoutHidden(Map<String, Object> state, String id) {
    if (id == null || id.isEmpty()) {
      return;
    }
    state.remove(id);
    state.keySet().removeIf(key -> key != null && key.startsWith(id + "-"));
    var dash = id.indexOf('-');
    if (dash > 0 && state.get(id.substring(0, dash)) instanceof Map<?, ?> nested) {
      var copy = new LinkedHashMap<String, Object>((Map<String, Object>) nested);
      withoutHidden(copy, id.substring(dash + 1));
      state.put(id.substring(0, dash), copy);
    }
  }

  /**
   * Request attribute: view model class name → the fields hidden from the caller for this request
   * whatever the class says: by the YAML layout it is drawn with (see {@code YamlUidlLoader}), or
   * because the page that holds it took their value from one of its own the caller may not read
   * (see {@code ScopeSeals}).
   */
  public static final String YAML_HIDDEN_ATTRIBUTE = "mateu.yamlHiddenFields";

  /** Adds {@code names} to what {@link #YAML_HIDDEN_ATTRIBUTE} hides of {@code type}. */
  public static void hide(Class<?> type, Collection<String> names, HttpRequest httpRequest) {
    hide(type.getName(), names, httpRequest);
  }

  /** {@link #hide(Class, Collection, HttpRequest)}, of the class of that name. */
  public static void hide(String type, Collection<String> names, HttpRequest httpRequest) {
    if (names.isEmpty()) {
      return;
    }
    var byType = new HashMap<Object, Object>();
    if (httpRequest.getAttribute(YAML_HIDDEN_ATTRIBUTE) instanceof Map<?, ?> before) {
      byType.putAll(before);
    }
    var hidden = new HashSet<Object>(names);
    if (byType.get(type) instanceof Set<?> already) {
      hidden.addAll(already);
    }
    byType.put(type, Set.copyOf(hidden));
    httpRequest.setAttribute(YAML_HIDDEN_ATTRIBUTE, Map.copyOf(byType));
  }

  /** What {@link #YAML_HIDDEN_ATTRIBUTE} hides of {@code source}. */
  public static java.util.Set<String> hiddenOf(Object source, HttpRequest httpRequest) {
    return hiddenOf(source.getClass(), httpRequest);
  }

  /** {@link #hiddenOf(Object, HttpRequest)}, of the class. */
  @SuppressWarnings("unchecked")
  public static java.util.Set<String> hiddenOf(Class<?> type, HttpRequest httpRequest) {
    if (httpRequest == null) {
      return java.util.Set.of();
    }
    var hidden = new HashSet<String>();
    if (httpRequest.getAttribute(YAML_HIDDEN_ATTRIBUTE) instanceof Map<?, ?> byType
        && byType.get(type.getName()) instanceof java.util.Set<?> set) {
      hidden.addAll((java.util.Set<String>) set);
    }
    // what is said of a class is said of the ones that extend it
    Class<?> c = type;
    do {
      // by the layout file the class itself names, wherever the view is drawn
      var file = io.mateu.core.application.runaction.YamlUidlLoader.specOf(c, httpRequest);
      if (file != null) {
        hidden.addAll(file.hiddenFields());
      }
      // and by those of the routes that open it, where another page shows it
      hidden.addAll(
          io.mateu.core.application.runaction.YamlUidlLoader.hiddenElsewhere(c, httpRequest));
      c = c.getSuperclass();
    } while (io.mateu.core.domain.FieldAccess.isApplicationType(c));
    return hidden;
  }

  /**
   * The instance itself when the caller may see all of it; otherwise its state as a map WITHOUT the
   * fields hidden from this caller — for the places that hand the raw instance to the wire as state
   * / initial data.
   */
  public static Object withoutRestricted(Object instance, HttpRequest httpRequest) {
    if (instance == null || instance instanceof Map<?, ?>) {
      return instance;
    }
    // a component is drawn, it is no value: the raw instance took the ones it holds along, and with
    // them the view an EmbeddedView shows, whole
    var holdsComponents = HOLDS_COMPONENTS.get(instance.getClass());
    if (!holdsComponents
        && !io.mateu.core.domain.FieldAccess.isGuarded(instance.getClass())
        && !io.mateu.core.infra.declarative.FormViewModel.holdsDependencies(instance.getClass())
        && hiddenOf(instance, httpRequest).isEmpty()) {
      return instance;
    }
    var map = new LinkedHashMap<>(toMap(instance));
    var stripped = stripRestricted(instance, map, httpRequest);
    // a view holding dependencies always travels as its map: the raw instance would serialise them
    return stripped == map
            && !holdsComponents
            && !io.mateu.core.infra.declarative.FormViewModel.holdsDependencies(instance.getClass())
        ? instance
        : stripped;
  }

  private static final ClassValue<Boolean> HOLDS_COMPONENTS =
      new ClassValue<>() {
        @Override
        protected Boolean computeValue(Class<?> type) {
          return io.mateu.core.infra.reflection.read.AllFieldsProvider.getAllFields(type).stream()
              .anyMatch(field -> Component.class.isAssignableFrom(field.getType()));
        }
      };

  public static String getAppRoute(Object potentialApp) {
    if (potentialApp.getClass().isAnnotationPresent(UI.class)) {
      return potentialApp.getClass().getAnnotation(UI.class).value();
    }
    return "";
  }
}
