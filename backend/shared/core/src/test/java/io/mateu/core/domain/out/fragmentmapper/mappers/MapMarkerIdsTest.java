package io.mateu.core.domain.out.fragmentmapper.mappers;

import static org.assertj.core.api.Assertions.assertThat;

import io.mateu.dtos.MapDto;
import io.mateu.dtos.MapMarkerDto;
import io.mateu.uidl.data.Map;
import io.mateu.uidl.data.MapMarker;
import java.util.List;
import org.junit.jupiter.api.Test;

/**
 * Markers authored without an {@code id} (every YAML map that predates the documented key) went out
 * with {@code "id": null}; the renderer keys its OpenLayers features by id, so all but one marker
 * vanished. A missing id is now generated from the marker's position in the list.
 */
class MapMarkerIdsTest {

  private static List<String> idsOnTheWire(List<MapMarker> markers) {
    var map = Map.builder().markers(markers).build();
    return ((MapDto) MapComponentMapper.mapMapToDto(map).metadata())
        .markers().stream().map(MapMarkerDto::id).toList();
  }

  @Test
  void markersWithoutAnIdGetAStableOneFromTheirPosition() {
    var ids =
        idsOnTheWire(
            List.of(
                MapMarker.builder().latitude(1).longitude(1).label("A").build(),
                MapMarker.builder().id("b").latitude(2).longitude(2).label("B").build(),
                MapMarker.builder().id(" ").latitude(3).longitude(3).label("C").build()));

    assertThat(ids).containsExactly("marker-0", "b", "marker-2");
  }

  @Test
  void theIdsAreTheSameOnEveryRender() {
    var markers = List.of(MapMarker.builder().latitude(1).longitude(1).build());

    assertThat(idsOnTheWire(markers)).isEqualTo(idsOnTheWire(markers));
  }
}
