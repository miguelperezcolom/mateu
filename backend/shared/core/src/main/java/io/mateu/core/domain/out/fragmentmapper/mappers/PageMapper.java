package io.mateu.core.domain.out.fragmentmapper.mappers;

import static io.mateu.core.domain.out.fragmentmapper.ComponentToFragmentDtoMapper.mapComponentToDto;

import io.mateu.core.domain.out.componentmapper.PageTypeResolver;
import io.mateu.core.domain.out.componentmapper.PageWidthResolver;
import io.mateu.dtos.BannerDto;
import io.mateu.dtos.BannerThemeDto;
import io.mateu.dtos.BreadcrumbDto;
import io.mateu.dtos.ClientSideComponentDto;
import io.mateu.dtos.ComponentDto;
import io.mateu.dtos.FabDto;
import io.mateu.dtos.PageDto;
import io.mateu.dtos.PeerNavDto;
import io.mateu.uidl.data.Button;
import io.mateu.uidl.data.PageBanner;
import io.mateu.uidl.fluent.PageView;
import io.mateu.uidl.fluent.UserTrigger;
import io.mateu.uidl.interfaces.ComponentTreeSupplier;
import io.mateu.uidl.interfaces.HttpRequest;

public class PageMapper {

  static BannerDto mapToBannerDto(PageBanner banner) {
    BannerThemeDto theme = BannerThemeDto.NONE;
    if (banner.theme() != null) {
      try {
        theme = BannerThemeDto.valueOf(banner.theme().name());
      } catch (IllegalArgumentException ignored) {
      }
    }
    return new BannerDto(
        theme,
        false,
        banner.closeable(),
        banner.title(),
        banner.description(),
        banner.timeoutSeconds());
  }

  /** The header's record/context switcher, or null. */
  static io.mateu.dtos.RecordSwitcherDto mapSwitcher(
      io.mateu.uidl.data.RecordSwitcher switcher, HttpRequest httpRequest) {
    if (switcher == null) {
      return null;
    }
    return io.mateu.dtos.RecordSwitcherDto.builder()
        .options(
            switcher.options().stream()
                .map(one -> FieldMapper.mapOption(one, httpRequest))
                .toList())
        .value(switcher.value())
        .type(switcher.type().name())
        .label(switcher.label())
        .searchable(switcher.searchable())
        .disabled(switcher.disabled())
        .actionId(
            switcher.actionId() != null && !switcher.actionId().isBlank()
                ? switcher.actionId()
                : io.mateu.uidl.interfaces.RecordSwitcherSupplier.ACTION_ID)
        .optionsSource(FieldMapper.mapRestDataSource(switcher.optionsSource()))
        .route(switcher.route() != null && !switcher.route().isBlank() ? switcher.route() : null)
        .build();
  }

  private static FabDto mapToFabDto(UserTrigger trigger) {
    if (trigger instanceof Button b) {
      return FabDto.builder()
          .id(b.actionId())
          .label(b.label())
          .icon(b.iconOnLeft())
          .actionId(b.actionId())
          .buttonStyle(b.buttonStyle() != null ? b.buttonStyle().name() : "primary")
          .build();
    }
    return null;
  }

  public static ComponentDto mapPageToDto(
      PageView page,
      ComponentTreeSupplier componentSupplier,
      String baseUrl,
      String route,
      String consumedRoute,
      String initiatorComponentId,
      HttpRequest httpRequest) {
    var formMetadataDto =
        PageDto.builder()
            .pageTitle(page.pageTitle())
            .level(page.level())
            .favicon(page.favicon())
            .title(
                io.mateu.core.application.runaction.RouteChains.dedupeTitle(
                    page.title(), httpRequest))
            .subtitle(page.subtitle())
            .overline(page.overline())
            .titlePlaceholder(page.titlePlaceholder())
            .titleIsText(
                io.mateu.core.domain.out.componentmapper.DataTitles.isData(
                        httpRequest, page.title())
                    ? Boolean.TRUE
                    : null)
            // inside a record master that offers "← Parent" instead (@App(backLink = PARENT)),
            // its tabs' pages carry no trail of their own
            .noBreadcrumbs(
                io.mateu.core.application.runaction.RouteChains.insideBackLinkApp(httpRequest)
                    ? Boolean.TRUE
                    : page.noBreadcrumbs())
            .breadcrumbs(
                page.breadcrumbs() != null
                    ? page.breadcrumbs().stream()
                        .map(breadcrumb -> new BreadcrumbDto(breadcrumb.text(), breadcrumb.link()))
                        .toList()
                    : null)
            .avatar(
                page.avatar() != null
                    ? mapComponentToDto(
                            null,
                            page.avatar(),
                            baseUrl,
                            route,
                            consumedRoute,
                            initiatorComponentId,
                            httpRequest)
                        .addStyle("width: 4rem;height: 4rem;")
                    : null)
            .badges(
                page.badges() != null
                    ? page.badges().stream().map(BadgeMapper::mapBadgeToBadgeDto).toList()
                    : null)
            .kpis(
                page.kpis() != null
                    ? page.kpis().stream().map(KPIMapper::mapKPIToKPIDto).toList()
                    : null)
            .header(
                page.header() != null
                    ? page.header().stream()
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
                        .toList()
                    : null)
            .footer(
                page.footer() != null
                    ? page.footer().stream()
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
                        .toList()
                    : null)
            .toolbar(
                page.toolbar() != null
                    ? page.toolbar().stream().map(FormMapper::mapToButtonDto).toList()
                    : null)
            .buttons(
                page.buttons() != null
                    ? page.buttons().stream().map(FormMapper::mapToButtonDto).toList()
                    : null)
            .fabs(
                page.fabs() != null
                    ? page.fabs().stream().map(PageMapper::mapToFabDto).toList()
                    : null)
            .banners(
                page.banners() != null
                    ? page.banners().stream().map(PageMapper::mapToBannerDto).toList()
                    : null)
            .toc(page.toc())
            .timestamp(page.timestamp())
            .peerNav(
                page.peerNav() != null
                    ? new PeerNavDto(
                        page.peerNav().prevLabel(),
                        page.peerNav().prevRoute(),
                        page.peerNav().nextLabel(),
                        page.peerNav().nextRoute())
                    : null)
            .switcher(mapSwitcher(page.switcher(), httpRequest))
            .pageWidth(PageWidthResolver.toWireName(page.pageWidth()))
            .pageType(PageTypeResolver.toWireName(page.pageType()))
            .build();
    return new ClientSideComponentDto(
        formMetadataDto,
        page.id(),
        page.content().stream()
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
            .toList(),
        page.style(),
        page.cssClasses(),
        null);
  }
}
