package io.mateu.sample1.app;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * The hierarchical dataset of the YAML collection-detail-over-a-tree fixture (specs/ui/cdtree):
 * regions › countries › hotels, each row carrying its {@code children}; the search keeps the
 * ancestors of every match. Groups are {@code viewable: false} — they expand, they do not open.
 */
@RestController
public class PlacesApi {

  record Place(String id, String name, String info, List<Place> children) {}

  static final List<Place> PLACES =
      List.of(
          new Place(
              "europe",
              "Europe",
              null,
              List.of(
                  new Place(
                      "spain",
                      "Spain",
                      null,
                      List.of(
                          new Place("palma", "Mirador Palace Palmeras", "Palma · 350 rooms", List.of()),
                          new Place("madrid", "Mirador Plaza España", "Madrid · 585 rooms", List.of()))),
                  new Place(
                      "germany",
                      "Germany",
                      null,
                      List.of(
                          new Place("berlin", "Mirador Plaza Berlin", "Berlin · 357 rooms", List.of()))))),
          new Place(
              "americas",
              "Americas",
              null,
              List.of(
                  new Place(
                      "mexico",
                      "Mexico",
                      null,
                      List.of(new Place("cancun", "Mirador Cancún", "Cancún · 569 rooms", List.of()))))));

  @GetMapping("/e2e-api/places/tree")
  public Map<String, Object> tree(@RequestParam(defaultValue = "") String search) {
    var content = new ArrayList<Map<String, Object>>();
    for (var place : PLACES) {
      var row = rowOf(place, search.toLowerCase().trim());
      if (row != null) {
        content.add(row);
      }
    }
    return Map.of("content", content, "totalElements", content.size());
  }

  @GetMapping("/e2e-api/places/{id}")
  public Map<String, Object> one(@PathVariable String id) {
    var found = find(PLACES, id);
    return found == null ? Map.of() : rowOf(found, "");
  }

  private static Place find(List<Place> places, String id) {
    for (var place : places) {
      if (place.id().equals(id)) {
        return place;
      }
      var inner = find(place.children(), id);
      if (inner != null) {
        return inner;
      }
    }
    return null;
  }

  private static Map<String, Object> rowOf(Place place, String search) {
    var children = new ArrayList<Map<String, Object>>();
    for (var child : place.children()) {
      var row = rowOf(child, search);
      if (row != null) {
        children.add(row);
      }
    }
    if (children.isEmpty() && !search.isEmpty() && !place.name().toLowerCase().contains(search)) {
      return null;
    }
    var row = new LinkedHashMap<String, Object>();
    row.put("id", place.id());
    row.put("name", place.name());
    row.put("info", place.info() == null ? "" : place.info());
    if (!place.children().isEmpty()) {
      row.put("viewable", false);
    }
    row.put("children", children);
    return row;
  }
}
