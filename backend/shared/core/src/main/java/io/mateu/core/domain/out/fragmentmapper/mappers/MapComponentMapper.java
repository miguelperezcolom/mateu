package io.mateu.core.domain.out.fragmentmapper.mappers;

import io.mateu.dtos.ClientSideComponentDto;
import io.mateu.dtos.MapDto;
import io.mateu.dtos.MapMarkerDto;
import io.mateu.uidl.data.Map;
import java.util.ArrayList;
import java.util.List;

public class MapComponentMapper {

  public static ClientSideComponentDto mapMapToDto(Map map) {
    return new ClientSideComponentDto(
        new MapDto(
            map.position(),
            map.zoom(),
            markersOf(map),
            map.markerActionId(),
            map.tileUrl(),
            map.attribution()),
        map.id() != null ? map.id() : "map",
        List.of(),
        map.style(),
        map.cssClasses(),
        null);
  }

  /**
   * The markers on the wire, each with an id: the renderer keys its features by marker id, so a
   * page whose markers declared none (every YAML map before the id was documented) sent {@code
   * "id": null} for all of them and OpenLayers kept only one. A marker without an id gets a stable
   * one from its position in the list.
   */
  static List<MapMarkerDto> markersOf(Map map) {
    if (map.markers() == null) {
      return List.of();
    }
    var markers = new ArrayList<MapMarkerDto>(map.markers().size());
    for (var index = 0; index < map.markers().size(); index++) {
      var marker = map.markers().get(index);
      if (marker == null) {
        continue;
      }
      markers.add(
          new MapMarkerDto(
              marker.id() != null && !marker.id().isBlank() ? marker.id() : "marker-" + index,
              marker.latitude(),
              marker.longitude(),
              marker.label(),
              marker.description(),
              marker.color()));
    }
    return markers;
  }
}
