package io.mateu.sample1.app.journeys;

import io.mateu.core.infra.declarative.orchestrators.crud.AutoCrud;
import io.mateu.uidl.annotations.Hidden;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.interfaces.CrudStore;
import io.mateu.uidl.interfaces.Identifiable;
import jakarta.validation.constraints.NotEmpty;
import java.util.List;
import java.util.Optional;
import java.util.concurrent.CopyOnWriteArrayList;

/**
 * The lines of an order (tests/journeys/child-lists.spec.ts): the list a page embeds. TEST-ONLY in
 * that it answers EVERYBODY's lines when it has no order, so a list that loses its parent shows.
 */
@Title("Lines")
public class JLinesCrud extends AutoCrud<JLinesCrud.Line> {

  public static class Line implements Identifiable {
    @Hidden public String id;
    @Hidden public String orderId;
    @NotEmpty public String product;

    public Line() {}

    Line(String id, String orderId, String product) {
      this.id = id;
      this.orderId = orderId;
      this.product = product;
    }

    @Override
    public String id() {
      return id;
    }

    @Override
    public String toString() {
      return product;
    }
  }

  static final List<Line> LINES = new CopyOnWriteArrayList<>();

  static {
    reset();
  }

  static void reset() {
    LINES.clear();
    LINES.add(new Line("L-1", "O-1", "Desk"));
    LINES.add(new Line("L-2", "O-1", "Lamp"));
    LINES.add(new Line("L-3", "O-2", "Chair"));
  }

  String orderId;

  public JLinesCrud() {}

  JLinesCrud(String orderId) {
    this.orderId = orderId;
  }

  @Override
  public CrudStore<Line> store() {
    return new CrudStore<>() {
      private boolean mine(Line line) {
        return orderId == null || orderId.isBlank() || orderId.equals(line.orderId);
      }

      @Override
      public Optional<Line> findById(String id) {
        return LINES.stream().filter(l -> mine(l) && l.id.equals(id)).findFirst();
      }

      @Override
      public String save(Line line) {
        if (line.id == null || line.id.isBlank()) {
          line.id = "L-" + (LINES.size() + 1);
          LINES.add(line);
        } else {
          LINES.replaceAll(l -> l.id.equals(line.id) ? line : l);
        }
        return line.id;
      }

      @Override
      public List<Line> findAll() {
        return LINES.stream().filter(this::mine).toList();
      }

      @Override
      public void deleteAllById(List<String> ids) {
        LINES.removeIf(l -> mine(l) && ids.contains(l.id));
      }
    };
  }
}
