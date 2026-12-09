package io.mateu.demo.fieldservice;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * A plain REST API the YAML "Parts catalogue" pages read and write ({@code specs/ui/parts*.yaml},
 * sources in {@code sources.yaml}) — no Mateu in it. Offline, the phone answers those pages from its
 * copy of the {@code parts} dataset, which the server pulls through this API and to which it sends
 * the changes made without connection ({@code offline.yaml}, {@code rest:}).
 */
@RestController
@RequestMapping("/api/parts")
public class PartsController {

  static final Map<String, Map<String, Object>> PARTS = new ConcurrentHashMap<>();

  static {
    seed();
  }

  /** The 12 parts the demo starts with. */
  static void seed() {
    PARTS.clear();
    var names =
        List.of(
            "Pressure valve:hydraulics:42.5",
            "Pump seal kit:hydraulics:18.9",
            "Hose 1/2 in:hydraulics:7.2",
            "Thermostat:heating:35",
            "Burner nozzle:heating:12.4",
            "Ignition electrode:heating:9.8",
            "Circuit breaker 16A:electrics:14",
            "Fuse 10A:electrics:0.9",
            "Contactor:electrics:27.3",
            "Filter cartridge:water:11.5",
            "Flow sensor:water:64",
            "Check valve:water:16.2");
    for (int i = 0; i < names.size(); i++) {
      var parts = names.get(i).split(":");
      var id = UUID.nameUUIDFromBytes(("part-" + i).getBytes()).toString();
      var part = new LinkedHashMap<String, Object>();
      part.put("id", id);
      part.put("code", String.format(Locale.ROOT, "P-%03d", i + 1));
      part.put("name", parts[0]);
      part.put("category", parts[1]);
      part.put("price", Double.parseDouble(parts[2]));
      PARTS.put(id, part);
    }
  }

  @GetMapping
  public Map<String, Object> list(
      @RequestParam(defaultValue = "0") int page,
      @RequestParam(defaultValue = "20") int size,
      @RequestParam(defaultValue = "") String search,
      @RequestParam(defaultValue = "") String category) {
    var words = search.isBlank() ? new String[0] : search.toLowerCase(Locale.ROOT).trim().split("\\s+");
    var matching = new ArrayList<Map<String, Object>>();
    for (var part : PARTS.values()) {
      var text = (part.get("code") + " " + part.get("name") + " " + part.get("category")).toLowerCase(Locale.ROOT);
      var found = true;
      for (var word : words) {
        found &= text.contains(word);
      }
      if (found
          && (category.isBlank()
              || String.valueOf(part.get("category")).toLowerCase(Locale.ROOT).contains(category.toLowerCase(Locale.ROOT)))) {
        matching.add(part);
      }
    }
    matching.sort(Comparator.comparing(p -> String.valueOf(p.get("code"))));
    var pageSize = size <= 0 ? 20 : size;
    var from = Math.min(matching.size(), page * pageSize);
    var to = Math.min(matching.size(), from + pageSize);
    return Map.of("content", matching.subList(from, to), "totalElements", matching.size());
  }

  @GetMapping("/{id}")
  public ResponseEntity<Map<String, Object>> one(@PathVariable String id) {
    var part = PARTS.get(id);
    return part == null ? ResponseEntity.notFound().build() : ResponseEntity.ok(part);
  }

  @PostMapping
  public ResponseEntity<Map<String, Object>> create(@RequestBody Map<String, Object> body) {
    var id = body.get("id") instanceof String s && !s.isBlank() ? s : UUID.randomUUID().toString();
    if (PARTS.containsKey(id)) {
      return ResponseEntity.status(HttpStatus.CONFLICT).build();
    }
    var part = new LinkedHashMap<>(body);
    part.put("id", id);
    if (!(part.get("code") instanceof String code) || code.isBlank()) {
      part.put("code", String.format(Locale.ROOT, "P-%03d", PARTS.size() + 1));
    }
    PARTS.put(id, part);
    return ResponseEntity.status(HttpStatus.CREATED).body(part);
  }

  @PutMapping("/{id}")
  public ResponseEntity<Map<String, Object>> update(
      @PathVariable String id, @RequestBody Map<String, Object> body) {
    var part = PARTS.get(id);
    if (part == null) {
      return ResponseEntity.notFound().build();
    }
    body.forEach(
        (k, v) -> {
          if (!"id".equals(k)) {
            part.put(k, v);
          }
        });
    return ResponseEntity.ok(part);
  }

  @DeleteMapping("/{id}")
  public ResponseEntity<Void> delete(@PathVariable String id) {
    return PARTS.remove(id) == null
        ? ResponseEntity.notFound().build()
        : ResponseEntity.noContent().build();
  }
}
