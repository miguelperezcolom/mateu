package io.mateu.core.domain.out.fragmentmapper.mappers;

import static io.mateu.core.domain.out.fragmentmapper.ComponentToFragmentDtoMapper.mapComponentToDto;

import io.mateu.dtos.ClientSideComponentDto;
import io.mateu.dtos.DataPageDto;
import io.mateu.dtos.GridDto;
import io.mateu.uidl.data.Grid;
import io.mateu.uidl.interfaces.HttpRequest;
import java.util.List;

public class GridMapper {

  public static ClientSideComponentDto mapGridToDto(
      Grid grid,
      String baseUrl,
      String route,
      String consumedRoute,
      String initiatorComponentId,
      HttpRequest httpRequest) {
    return new ClientSideComponentDto(
        new GridDto(
            Children.orEmpty(grid.content()).stream()
                .map(
                    column ->
                        mapComponentToDto(
                            null,
                            column,
                            baseUrl,
                            route,
                            consumedRoute,
                            initiatorComponentId,
                            httpRequest))
                .toList(),
            gatePage(grid, httpRequest),
            grid.tree(),
            grid.size(),
            grid.wrapCellContent(),
            grid.compact(),
            grid.noBorder(),
            grid.noRowBorder(),
            grid.columnBorders(),
            grid.rowStripes(),
            grid.vaadinGridCellBackground(),
            grid.vaadinGridCellPadding(),
            grid.expanded()),
        grid.id(),
        List.of(),
        grid.style(),
        grid.cssClasses(),
        null);
  }

  private static DataPageDto gatePage(Grid grid, io.mateu.uidl.interfaces.HttpRequest httpRequest) {
    if (grid == null) {
      return null;
    }
    if (grid.page() == null) {
      return null;
    }
    return new DataPageDto(
        (java.util.List<?>) DataMapper.readableValue(grid.page().content(), httpRequest),
        grid.page().totalElements());
  }
}
