package io.mateu.core.domain.out.fragmentmapper;

import static io.mateu.core.domain.ComponentState.getState;
import static io.mateu.core.domain.out.fragmentmapper.ComponentToFragmentDtoMapper.mapComponentToDto;
import static io.mateu.core.domain.out.fragmentmapper.mappers.DataMapper.mapDataToDto;
import static io.mateu.core.domain.out.fragmentmapper.mappers.StateMapper.mapStateToDto;
import static io.mateu.core.infra.declarative.orchestrators.crud.DataLayer.createData;

import io.mateu.core.application.runaction.PartialExpander;
import io.mateu.dtos.ComponentDto;
import io.mateu.dtos.UIFragmentActionDto;
import io.mateu.dtos.UIFragmentDto;
import io.mateu.uidl.data.Data;
import io.mateu.uidl.data.State;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.interfaces.ComponentTreeSupplier;
import io.mateu.uidl.interfaces.DataSupplier;
import io.mateu.uidl.interfaces.HttpRequest;
import java.util.Optional;

public final class UIFragmentAssembler {

  public static UIFragmentDto mapComponentToFragment(
      ComponentTreeSupplier componentSupplier,
      Component component,
      String baseUrl,
      String route,
      String consumedRoute,
      String initiatorComponentId,
      HttpRequest httpRequest) {
    // Fragments are an authoring concept: they are inlined here, once, so that nothing downstream
    // — no mapper, no DTO, no renderer — ever has to know they existed.
    component = PartialExpander.expand(component, httpRequest);
    if (component instanceof State state) {
      return mapStateToDto(state, initiatorComponentId, httpRequest);
    }
    if (component instanceof Data data) {
      return mapDataToDto(data, initiatorComponentId, componentSupplier, httpRequest);
    }
    if (component != null && component.containerId() != null) {
      initiatorComponentId = component.containerId();
    }
    // an action answered with an ActionPanel: it opens at once as a layer (an overlay, like a
    // Dialog), bound to the clicked row when a row action asked for it
    ComponentDto componentDto =
        component instanceof io.mateu.uidl.data.ActionPanel panel
            ? io.mateu.core.domain.out.fragmentmapper.mappers.ActionPanelMapper
                .mapOpenedActionPanelToDto(panel, httpRequest)
            : mapComponentToDto(
                componentSupplier,
                component,
                baseUrl,
                route,
                consumedRoute,
                initiatorComponentId,
                httpRequest);
    return new UIFragmentDto(
        initiatorComponentId,
        componentDto,
        getState(componentSupplier, httpRequest),
        getData(httpRequest, componentSupplier),
        UIFragmentActionDto.Replace,
        component != null ? component.containerId() : null);
  }

  public static Object getData(HttpRequest httpRequest, Object instance) {
    if (instance instanceof DataSupplier dataSupplier) {
      return dataSupplier.data(httpRequest);
    }
    var data = getData(httpRequest);
    if (data == null && instance != null) {
      return createData(instance, httpRequest);
    }
    return data;
  }

  public static Object getData(HttpRequest httpRequest) {
    if (httpRequest == null) {
      return null;
    }
    var data = httpRequest.getAttribute("data");
    if (data instanceof Optional<?>) {
      data = ((Optional<?>) data).orElse(null);
    }
    return data;
  }
}
