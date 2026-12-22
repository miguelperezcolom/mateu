package io.mateu.core.infra.reflection;

import static io.mateu.core.domain.out.CommandMapper.mapToCommandDtos;
import static io.mateu.core.domain.out.MessageMapper.mapToAppendBanners;
import static io.mateu.core.domain.out.MessageMapper.mapToBannerDtos;
import static io.mateu.core.domain.out.MessageMapper.mapToMessageDtos;

import io.mateu.core.domain.out.UiIncrementMapper;
import io.mateu.core.domain.out.componentmapper.ReflectionObjectToComponentMapper;
import io.mateu.core.domain.out.fragmentmapper.ComponentFragmentMapper;
import io.mateu.dtos.BannerDto;
import io.mateu.dtos.MessageDto;
import io.mateu.dtos.UICommandDto;
import io.mateu.dtos.UIFragmentDto;
import io.mateu.dtos.UIIncrementDto;
import io.mateu.uidl.data.AppData;
import io.mateu.uidl.data.AppState;
import io.mateu.uidl.data.Notification;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.MapsToDto;
import jakarta.inject.Inject;
import jakarta.inject.Named;
import jakarta.inject.Singleton;
import java.util.List;
import lombok.RequiredArgsConstructor;
import reactor.core.publisher.Mono;

@Named
@Singleton
@RequiredArgsConstructor(onConstructor_ = @Inject)
public class ReflectionUiIncrementMapper implements UiIncrementMapper {

  private final ComponentFragmentMapper componentFragmentMapper;
  private final ReflectionObjectToComponentMapper reflectionFragmentMapper;
  private final io.mateu.uidl.interfaces.Translator translator;

  @Override
  public boolean supports(Object instance) {
    return true;
  }

  @Override
  // todo: add metadata from the method annotations
  public Mono<UIIncrementDto> map(
      Object instance,
      String baseUrl,
      String rawRoute,
      String consumedRoute,
      String initiatorComponentId,
      HttpRequest httpRequest) {
    var route = removeQueryParamsFromRoute(rawRoute);
    if (instance == null) {
      return Mono.empty();
    }
    if (instance instanceof UIIncrementDto uiIncrementDto) {
      return Mono.just(uiIncrementDto);
    }
    if (instance instanceof MapsToDto mapsToDto) {
      return Mono.just(mapsToDto.toUIIncrementDto());
    }
    if (instance instanceof Mono<?> mono) {
      return mono.flatMap(
          object -> map(object, baseUrl, route, consumedRoute, initiatorComponentId, httpRequest));
    }
    instance = textAsMessage(instance, httpRequest);
    translateLongTaskOpening(instance, httpRequest);
    // A domain object with a registered ComponentAdapter is bridged into the supplier interfaces so
    // the adapter's components + state + data flow through the rest of the pipeline unchanged.
    var adapter = io.mateu.core.infra.adapters.AdapterRegistry.find(instance.getClass());
    if (adapter != null) {
      instance = new io.mateu.core.infra.adapters.AdaptedComponentTree(instance, adapter);
    }
    // Page-level inference (@AutoPage): a plain class whose structure spells an archetype is
    // bridged into it, same substitution pattern as the adapter above.
    else if (io.mateu.core.domain.out.componentmapper.PageInference.composesDashboard(
        instance.getClass())) {
      instance =
          new io.mateu.core.infra.declarative.orchestrators.dashboard.InferredDashboard(instance);
    } else if (io.mateu.core.domain.out.componentmapper.PageInference.composesWelcome(
        instance.getClass())) {
      instance =
          new io.mateu.core.infra.declarative.orchestrators.welcome.InferredWelcome(instance);
    }
    // The whole increment is mapped with the app's translator as the context — not only the
    // component tree: the window title (CommandMapper), messages and banners of a REFLECTED page
    // are read off the same annotations, and outside the context ${i18n.x} reached the wire raw
    // (YAML pages translate their whole tree, so the two authoring paths disagreed).
    var outer = io.mateu.core.domain.out.componentmapper.TranslatorContext.isSet();
    if (!outer && translator != null) {
      io.mateu.core.domain.out.componentmapper.TranslatorContext.set(translator, httpRequest);
    }
    try {
      var fragments =
          mapToFragments(
              instance, baseUrl, route, consumedRoute, initiatorComponentId, httpRequest);
      return Mono.just(
          new UIIncrementDto(
              mapToCommands(instance, baseUrl, httpRequest),
              mapToMessages(instance, baseUrl, httpRequest),
              fragments,
              mapToBanners(instance, baseUrl, httpRequest),
              mapToAppendBanners(instance),
              mapToAppData(instance, baseUrl, httpRequest),
              mapToAppState(instance, baseUrl, httpRequest),
              UIIncrementDto.WIRE_VERSION));
    } finally {
      if (!outer) {
        io.mateu.core.domain.out.componentmapper.TranslatorContext.clear();
      }
    }
  }

  public static String removeQueryParamsFromRoute(String rawRoute) {
    var route = rawRoute.contains("?") ? rawRoute.substring(0, rawRoute.indexOf("?")) : rawRoute;
    if ("/".equals(route)) {
      route = "";
    }
    return route;
  }

  private Object mapToAppData(Object instance, String baseUrl, HttpRequest httpRequest) {
    if (instance instanceof AppData appData) {
      return appData.data();
    }
    return null;
  }

  private Object mapToAppState(Object instance, String baseUrl, HttpRequest httpRequest) {
    if (instance instanceof AppState appState) {
      return appState.state();
    }
    // A route may seed the app state (stashed during resolution). Emit it MERGED UNDER the client's
    // request app state so the route's values are defaults and the persisted @AppContext still wins
    // — the client replaces its store with what we return, so it must carry the client's values
    // too.
    if (httpRequest != null
        && httpRequest.getAttribute("_routeAppState") instanceof java.util.Map<?, ?> seeds
        && !seeds.isEmpty()) {
      var merged = new java.util.LinkedHashMap<String, Object>();
      seeds.forEach((key, value) -> merged.put(String.valueOf(key), value));
      try {
        var rq = httpRequest.runActionRq();
        if (rq != null && rq.appState() != null) {
          merged.putAll(rq.appState());
        }
      } catch (Exception ignored) {
        // no run-action request in hand (e.g. a bare index load): the seeds stand alone
      }
      return merged;
    }
    return null;
  }

  private List<UICommandDto> mapToCommands(
      Object instance, String baseUrl, HttpRequest httpRequest) {
    return mapToCommandDtos(instance, baseUrl, httpRequest);
  }

  private List<MessageDto> mapToMessages(Object instance, String baseUrl, HttpRequest httpRequest) {
    return mapToMessageDtos(instance, baseUrl, httpRequest);
  }

  private List<BannerDto> mapToBanners(Object instance, String baseUrl, HttpRequest httpRequest) {
    return mapToBannerDtos(instance, baseUrl, httpRequest);
  }

  private List<UIFragmentDto> mapToFragments(
      Object instance,
      String baseUrl,
      String route,
      String consumedRoute,
      String initiatorComponentId,
      HttpRequest httpRequest) {
    return FragmentListMapper.mapToFragments(
        instance,
        baseUrl,
        route,
        consumedRoute,
        initiatorComponentId,
        httpRequest,
        componentFragmentMapper,
        reflectionFragmentMapper);
  }

  /**
   * What an action answered as plain text is a message, not a new screen. It used to go down the
   * path of any other returned object and REPLACE the component that ran the action with a {@code
   * <p>} holding the text: the form vanished behind its own confirmation. Only for an action — a
   * route is not loaded by returning text, and the rest of that path is left as it was.
   */
  /**
   * A {@code LongTask}'s progress dialog opens with {@link
   * io.mateu.uidl.data.LongTask#STARTING_TEXT} — English, built in uidl where there is no request —
   * translated here like the rest of the framework's texts (it was a hard-coded Spanish
   * "Iniciando...").
   */
  private void translateLongTaskOpening(Object instance, HttpRequest httpRequest) {
    if (instance instanceof io.mateu.uidl.data.Dialog dialog
        && dialog.initialData() instanceof java.util.Map<?, ?> data
        && io.mateu.uidl.data.LongTask.STARTING_TEXT.equals(
            data.get(io.mateu.uidl.data.LongTask.PROGRESS_TEXT_KEY))) {
      try {
        @SuppressWarnings("unchecked")
        var mutable = (java.util.Map<String, Object>) data;
        mutable.put(
            io.mateu.uidl.data.LongTask.PROGRESS_TEXT_KEY,
            translator.translate(io.mateu.uidl.data.LongTask.STARTING_TEXT, httpRequest));
      } catch (UnsupportedOperationException ignored) {
        // an immutable initialData is not a LongTask's: leave it as it is
      }
    }
  }

  private static Object textAsMessage(Object instance, HttpRequest httpRequest) {
    if (!isAction(httpRequest)) {
      return instance;
    }
    if (instance instanceof CharSequence
        || (instance instanceof Notification && !isReservedAction(httpRequest))) {
      return asMessage(instance);
    }
    if (instance instanceof java.util.Collection<?> collection
        && collection.stream()
            .anyMatch(item -> item instanceof CharSequence || item instanceof Notification)) {
      return collection.stream().map(ReflectionUiIncrementMapper::asMessage).toList();
    }
    return instance;
  }

  /**
   * Text, and a {@code Notification}, answered by an action are toasts. A Notification went down
   * the fragment path like a new screen and REPLACED the component that ran the action: the toast
   * showed, the buttons that asked for it were gone. It is a neutral toast where Vaadin's
   * notification opened (bottom start, 5 s); a severity, a sticky error or an undo are a Message.
   */
  private static Object asMessage(Object item) {
    if (item instanceof CharSequence text) {
      return new io.mateu.uidl.data.Message(text.toString());
    }
    if (item instanceof Notification notification) {
      return io.mateu.uidl.data.Message.builder()
          .variant(io.mateu.uidl.data.NotificationVariant.info)
          .position(io.mateu.uidl.data.NotificationPosition.bottomStart)
          .title(notification.title() == null ? "" : notification.title())
          .text(notification.text())
          .duration(5000)
          .build();
    }
    return item;
  }

  /**
   * The authoring actions ({@code __preview__} and the like) draw the component they are given: a
   * Notification previewed in the visual editor is the component itself, not a toast.
   */
  private static boolean isReservedAction(HttpRequest httpRequest) {
    try {
      var actionId = httpRequest.runActionRq().actionId();
      return actionId.startsWith("__") && actionId.endsWith("__");
    } catch (Exception e) {
      return false;
    }
  }

  private static boolean isAction(HttpRequest httpRequest) {
    try {
      var rq = httpRequest == null ? null : httpRequest.runActionRq();
      var actionId = rq == null ? null : rq.actionId();
      return actionId != null && !actionId.isBlank() && !"__load__".equals(actionId);
    } catch (Exception e) {
      return false;
    }
  }
}
