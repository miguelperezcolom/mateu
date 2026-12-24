package io.mateu.core.domain.out.fragmentmapper.mappers;

import static io.mateu.core.domain.out.fragmentmapper.ComponentToFragmentDtoMapper.mapComponentToDto;

import io.mateu.dtos.ClientSideComponentDto;
import io.mateu.dtos.ComponentDto;
import io.mateu.dtos.FoldoutLayoutDto;
import io.mateu.dtos.FoldoutNavigationDto;
import io.mateu.dtos.FoldoutPanelInfoDto;
import io.mateu.uidl.data.FoldoutLayout;
import io.mateu.uidl.data.FoldoutNavigation;
import io.mateu.uidl.data.FoldoutPanel;
import io.mateu.uidl.data.LoadedPart;
import io.mateu.uidl.interfaces.HttpRequest;
import java.util.ArrayList;
import java.util.List;

public class FoldoutLayoutMapper {

  public static ClientSideComponentDto mapFoldoutLayoutToDto(
      FoldoutLayout foldoutLayout,
      String baseUrl,
      String route,
      String consumedRoute,
      String initiatorComponentId,
      HttpRequest httpRequest) {
    List<ComponentDto> children = new ArrayList<>();
    if (foldoutLayout.overview() != null) {
      children.add(
          mapComponentToDto(
                  null,
                  foldoutLayout.overview(),
                  baseUrl,
                  route,
                  consumedRoute,
                  initiatorComponentId,
                  httpRequest)
              .setSlot("overview"));
    }
    List<FoldoutPanelInfoDto> panelInfos = new ArrayList<>();
    List<FoldoutPanel> panels = foldoutLayout.panels() != null ? foldoutLayout.panels() : List.of();
    for (int i = 0; i < panels.size(); i++) {
      FoldoutPanel panel = panels.get(i);
      panelInfos.add(
          FoldoutPanelInfoDto.builder()
              .title(panel.title())
              .subtitle(panel.subtitle())
              .icon(panel.icon())
              .open(panel.open())
              .autoOpen(Boolean.TRUE.equals(panel.autoOpen()) ? Boolean.TRUE : null)
              .width(panel.width())
              .build());
      if (panel.content() != null) {
        children.add(
            // a panel is no component of its own on the wire: what loads is its content
            Loads.part(
                    new LoadedPart(panel.id(), panel.content(), panel.load()),
                    mapComponentToDto(
                        null,
                        panel.content(),
                        baseUrl,
                        route,
                        consumedRoute,
                        initiatorComponentId,
                        httpRequest),
                    httpRequest)
                .setSlot("panel-" + i));
      }
      if (panel.summary() != null) {
        children.add(
            mapComponentToDto(
                    null,
                    panel.summary(),
                    baseUrl,
                    route,
                    consumedRoute,
                    initiatorComponentId,
                    httpRequest)
                .setSlot("summary-" + i));
      }
    }
    List<String> badgeTexts = new ArrayList<>();
    if (foldoutLayout.badges() != null) {
      for (io.mateu.uidl.data.Badge badge : foldoutLayout.badges()) {
        if (badge != null && badge.text() != null && !badge.text().isBlank()) {
          badgeTexts.add(badge.text());
        }
      }
    }
    return new ClientSideComponentDto(
        FoldoutLayoutDto.builder()
            .panels(panelInfos)
            .headerTitle(foldoutLayout.headerTitle())
            .badges(badgeTexts)
            .orientation(
                (foldoutLayout.orientation() != null
                        ? foldoutLayout.orientation()
                        : io.mateu.uidl.data.FoldoutOrientation.vertical)
                    .name())
            .navigation(mapNavigation(foldoutLayout.navigation()))
            .overviewEditActionId(foldoutLayout.overviewEditActionId())
            .build(),
        foldoutLayout.id(),
        children,
        foldoutLayout.style(),
        foldoutLayout.cssClasses(),
        null);
  }

  private static FoldoutNavigationDto mapNavigation(FoldoutNavigation navigation) {
    if (navigation == null) {
      return null;
    }
    return FoldoutNavigationDto.builder()
        .title(navigation.title())
        .parentLabel(navigation.parentLabel())
        .parentActionId(navigation.parentActionId())
        .previousActionId(navigation.previousActionId())
        .nextActionId(navigation.nextActionId())
        .build();
  }
}
