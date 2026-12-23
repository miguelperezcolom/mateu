package io.mateu.core.domain.out.componentmapper;

import static io.mateu.core.domain.out.componentmapper.ReflectionAppMapper.mapToAppComponent;
import static io.mateu.core.domain.out.componentmapper.ReflectionPageMapper.mapToPageComponent;
import static io.mateu.core.domain.out.componentmapper.ViewTypeClassifier.isApp;
import static io.mateu.core.domain.out.componentmapper.ViewTypeClassifier.isPage;
import static io.mateu.core.domain.out.fragmentmapper.ComponentToFragmentDtoMapper.mapComponentToDto;
import static io.mateu.core.domain.out.fragmentmapper.UIFragmentAssembler.getData;
import static io.mateu.core.domain.out.fragmentmapper.mappers.ActionMapper.mapActions;
import static io.mateu.core.domain.out.fragmentmapper.mappers.EmitsMapper.emitsName;
import static io.mateu.core.domain.out.fragmentmapper.mappers.RuleMapper.mapRules;
import static io.mateu.core.domain.out.fragmentmapper.mappers.TriggerMapper.mapTriggers;
import static io.mateu.core.domain.out.fragmentmapper.mappers.ValidationMapper.mapValidations;

import io.mateu.core.application.runaction.LayoutDeltaApplier;
import io.mateu.core.application.runaction.YamlUidlLoader;
import io.mateu.core.infra.reflection.MetaAnnotations;
import io.mateu.dtos.ServerSideComponentDto;
import io.mateu.dtos.UIFragmentActionDto;
import io.mateu.dtos.UIFragmentDto;
import io.mateu.uidl.annotations.ConfirmOnNavigationIfDirty;
import io.mateu.uidl.annotations.UISpec;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.interfaces.ComponentTreeSupplier;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.StateSupplier;
import jakarta.inject.Inject;
import jakarta.inject.Named;
import jakarta.inject.Singleton;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;

@Named
@Singleton
@RequiredArgsConstructor(onConstructor_ = @Inject)
public class ReflectionObjectToComponentMapper {

  private final YamlUidlLoader yamlUidlLoader;

  public Object mapToComponent(
      Object instance,
      String baseUrl,
      String route,
      String consumedRoute,
      String initiatorComponentId,
      HttpRequest httpRequest) {
    // an archetype opened from an app's @Menu is a field's value, never created nor hydrated for
    // the
    // request: without this its tree was built with no request, and a collection's rows, which
    // travel in the request's data, were lost
    io.mateu.core.domain.RequestBound.bind(instance, httpRequest);
    if (instance instanceof ServerSideComponentDto serverSideComponentDto) {
      if (serverSideComponentDto != null && serverSideComponentDto.containerId() != null) {
        initiatorComponentId = serverSideComponentDto.containerId();
      }
      return new UIFragmentDto(
          initiatorComponentId,
          serverSideComponentDto,
          serverSideComponentDto.initialData(),
          getData(httpRequest),
          UIFragmentActionDto.Replace,
          serverSideComponentDto.containerId());
    }
    if (!(instance instanceof ComponentTreeSupplier)) {
      // Layout from a YAML file bound to this instance as its ModelView: either the class points at
      // the YAML (@UISpec) or the route's YAML points at this class (modelView:). Applied on every
      // request for the route — first load AND action round-trips — so the layout stays
      // authoritative.
      Component component = null;
      var uiSpec = MetaAnnotations.find(instance.getClass(), UISpec.class);
      if (uiSpec != null) {
        component = yamlUidlLoader.loadFromSpec(uiSpec.value());
        if (component == null) {
          yamlUidlLoader.refuseUnreadable(uiSpec.value());
        }
      } else {
        component = yamlUidlLoader.layoutForRoute(route, instance.getClass(), httpRequest);
      }
      if (component != null) {
        return buildPageUIFragment(
            instance, component, baseUrl, route, consumedRoute, initiatorComponentId, httpRequest);
      }
    }
    if (isApp(instance.getClass(), route)) {
      return mapToAppComponent(
          instance, baseUrl, route, consumedRoute, initiatorComponentId, httpRequest);
    }
    if (isPage(instance, route)) {
      return buildPageUIFragment(
          instance,
          // A `layoutDelta:` is re-applied to the FRESHLY inferred tree on every request — that is
          // the whole difference from a `layout:`, which is a snapshot and stops the screen from
          // re-deriving. Empty (the overwhelming case) returns the same instance.
          LayoutDeltaApplier.apply(
              mapToPageComponent(
                  instance, baseUrl, route, consumedRoute, initiatorComponentId, httpRequest),
              yamlUidlLoader.deltaForRoute(route, instance.getClass())),
          baseUrl,
          route,
          consumedRoute,
          initiatorComponentId,
          httpRequest);
    }
    return instance;
  }

  private UIFragmentDto buildPageUIFragment(
      Object instance,
      Component component,
      String baseUrl,
      String route,
      String consumedRoute,
      String initiatorComponentId,
      HttpRequest httpRequest) {
    var content =
        mapComponentToDto(
            null, component, baseUrl, route, consumedRoute, initiatorComponentId, httpRequest);
    // A StateSupplier says what its state is — behind a YAML layout too (it used to send the raw
    // instance, so the supplied state never reached the page). Never the raw instance when an
    // @EyesOnly field is hidden from this caller: getState strips those as well.
    var state =
        instance instanceof StateSupplier
            ? io.mateu.core.domain.ComponentState.getState(instance, httpRequest)
            : io.mateu.core.domain.ComponentState.withoutRestricted(instance, httpRequest);
    return new UIFragmentDto(
        initiatorComponentId,
        new ServerSideComponentDto(
            UUID.randomUUID().toString(),
            instance.getClass().getName(),
            consumedRoute,
            List.of(content),
            state,
            "",
            "",
            io.mateu.core.domain.out.fragmentmapper.mappers.TreeActionHarvester.withTreeActions(
                mapActions(instance, httpRequest), instance, content, httpRequest),
            mapTriggers(instance, httpRequest),
            mapRules(instance, httpRequest),
            mapValidations(instance, route, httpRequest),
            null,
            null,
            MetaAnnotations.isPresent(instance.getClass(), ConfirmOnNavigationIfDirty.class),
            emitsName(instance),
            PageWidthResolver.wirePageWidth(instance),
            pageTypeOf(instance, route),
            StaticViewResolver.isStatic(instance),
            null),
        state,
        getData(httpRequest, instance),
        UIFragmentActionDto.Replace,
        null);
  }

  /**
   * The page type of a page rendered for {@code route}: the {@code pageType:} its YAML definition
   * declares when that definition is bound to this instance's class (the YAML twin of
   * {@code @PageTemplate} — and the more specific of the two, as its {@code layout:} is), else the
   * resolver's.
   */
  private String pageTypeOf(Object instance, String route) {
    var declared = yamlUidlLoader.pageTypeForRoute(route, instance.getClass());
    return declared != null ? declared : PageTypeResolver.wirePageType(instance);
  }
}
