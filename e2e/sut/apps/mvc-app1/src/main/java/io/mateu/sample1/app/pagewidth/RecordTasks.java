package io.mateu.sample1.app.pagewidth;

import io.mateu.core.infra.declarative.orchestrators.crud.AutoCrud;
import io.mateu.uidl.annotations.Section;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.interfaces.CrudStore;
import io.mateu.uidl.interfaces.Identifiable;
import jakarta.validation.constraints.NotEmpty;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import lombok.AllArgsConstructor;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

/**
 * A crud mounted in an app shell's menu, so its record page ({@code /record-shell/tasks/r1}) is a
 * record page INSIDE a shell — where the 3.0.19 field report saw the header in a narrower white box
 * over the grey canvas. Eight fields in five sections: the form infers two columns and the page
 * shows its section index (the header is pinned). Backs page-width.spec.ts and the
 * cross-renderer UX catalogue.
 */
@Title("Record tasks")
public class RecordTasks extends AutoCrud<RecordTasks.RecordTask> {

  @Override
  public CrudStore<RecordTask> store() {
    return STORE;
  }

  @Getter
  @Setter
  @NoArgsConstructor
  @AllArgsConstructor
  public static class RecordTask implements Identifiable {
    @Section("General")
    String id;

    @NotEmpty String title;
    String owner;

    @Section("Status")
    String status;

    int priority;

    @Section("Project")
    String project;

    @Section("Customer")
    String customer;

    @Section("Region")
    String region;

    @Override
    public String id() {
      return id;
    }

    @Override
    public String toString() {
      return title != null ? title : "New task";
    }
  }

  static final CrudStore<RecordTask> STORE =
      new CrudStore<>() {
        private final Map<String, RecordTask> db =
            new LinkedHashMap<>(
                Map.of(
                    "r1",
                    new RecordTask(
                        "r1", "Quarterly report", "Ana", "Open", 1, "Finance", "Mirador", "EMEA"),
                    "r2",
                    new RecordTask(
                        "r2", "Supplier audit", "Luis", "Done", 2, "Purchasing", "Acme", "LATAM")));

        @Override
        public Optional<RecordTask> findById(String id) {
          return Optional.ofNullable(db.get(id));
        }

        @Override
        public String save(RecordTask entity) {
          if (entity.getId() == null || entity.getId().isBlank()) {
            entity.setId(UUID.randomUUID().toString());
          }
          db.put(entity.getId(), entity);
          return entity.getId();
        }

        @Override
        public List<RecordTask> findAll() {
          return new ArrayList<>(db.values());
        }

        @Override
        public void deleteAllById(List<String> ids) {
          ids.forEach(db::remove);
        }
      };
}
