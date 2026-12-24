package io.mateu.sample1.app.loads;

import java.util.Arrays;
import java.util.List;
import java.util.Map;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** A slow service: {@code ms} is how long it takes. */
@RestController
public class LoadsApi {

  @GetMapping("/e2e-api/loads/guest")
  public Map<String, Object> guest(@RequestParam(defaultValue = "1500") long ms) throws Exception {
    Thread.sleep(ms);
    return Map.of("name", "Ann Lee", "notes", "Allergic to nuts");
  }

  @GetMapping("/e2e-api/loads/figures")
  public Map<String, Object> figures() throws Exception {
    Thread.sleep(1500);
    return Map.of("total", 42);
  }

  @GetMapping("/e2e-api/loads/customers/{id}")
  public Map<String, Object> customer(@PathVariable String id) throws Exception {
    Thread.sleep(800);
    return Map.of("name", "Customer " + id);
  }

  @GetMapping("/e2e-api/loads/customers")
  public List<Map<String, Object>> customers(@RequestParam String ids) throws Exception {
    Thread.sleep(800);
    return Arrays.stream(ids.split(","))
        .map(id -> Map.<String, Object>of("id", id, "city", "City of " + id))
        .toList();
  }
}
