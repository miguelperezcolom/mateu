package io.mateu.sample1.app.loads;

import io.mateu.core.infra.declarative.orchestrators.crud.AutoCrud;
import io.mateu.uidl.annotations.InlineEditing;
import io.mateu.uidl.annotations.Load;
import io.mateu.uidl.annotations.ReadOnly;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.interfaces.CrudStore;
import io.mateu.uidl.interfaces.Identifiable;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentSkipListMap;

/** Rows edited in place while one of their columns still loads. */
@UI("/loads-inline")
@Title("Order lines")
@InlineEditing
public class LoadsInline extends AutoCrud<LoadsInline.Line> {

  public record Line(
      String id,
      @ReadOnly String customerId,
      String notes,
      int quantity,
      @ReadOnly
          @Load(
              url = "/e2e-api/loads/customers/${row.customerId}",
              proxy = true,
              valuePath = "name")
          String customer)
      implements Identifiable {}

  static final Map<String, Line> LINES = new ConcurrentSkipListMap<>();

  static {
    for (int i = 1; i <= 4; i++) {
      LINES.put("L-" + i, new Line("L-" + i, "C-" + i, "Notes " + i, i, "Stored name " + i));
    }
  }

  @Override
  public CrudStore<Line> store() {
    return new CrudStore<>() {
      @Override
      public Optional<Line> findById(String id) {
        return Optional.ofNullable(LINES.get(id));
      }

      @Override
      public String save(Line line) {
        System.out.println("loads-inline stores " + line);
        LINES.put(line.id(), line);
        return line.id();
      }

      @Override
      public List<Line> findAll() {
        return new ArrayList<>(LINES.values());
      }

      @Override
      public void deleteAllById(List<String> ids) {
        ids.forEach(LINES::remove);
      }
    };
  }
}
