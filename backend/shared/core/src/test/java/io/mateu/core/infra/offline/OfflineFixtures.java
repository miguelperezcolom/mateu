package io.mateu.core.infra.offline;

import io.mateu.core.infra.declarative.orchestrators.crud.AutoCrud;
import io.mateu.uidl.annotations.EyesOnly;
import io.mateu.uidl.annotations.Menu;
import io.mateu.uidl.annotations.ReadOnly;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.annotations.Version;
import io.mateu.uidl.interfaces.CrudStore;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.Identifiable;
import io.mateu.uidl.offline.ConflictPolicy;
import io.mateu.uidl.offline.Offline;
import io.mateu.uidl.offline.OfflineDataset;
import io.mateu.uidl.offline.PushOutcome;
import io.mateu.uidl.offline.RecordChange;
import io.mateu.uidl.offline.SyncDirection;
import io.mateu.uidl.offline.SyncPage;
import io.mateu.uidl.offline.SyncSource;
import jakarta.validation.constraints.NotEmpty;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

/** The fixtures of the offline suites: a technician's work orders, products and readings. */
public final class OfflineFixtures {

  private OfflineFixtures() {}

  public enum Status {
    OPEN,
    IN_PROGRESS,
    DONE
  }

  @Data
  @NoArgsConstructor
  @AllArgsConstructor
  public static class Job implements Identifiable {
    String id;
    @NotEmpty String title;
    String customer;
    Status status;
    Integer priority;

    @EyesOnly(roles = "manager")
    String internalNote;

    @ReadOnly String createdBy;
    @Version int version;

    @Override
    public String id() {
      return id;
    }
  }

  public record Part(String id, String name, double price) implements Identifiable {}

  /** An inspection made on site, with a photo taken offline (protocol.md §6). */
  public record Inspection(
      String id,
      String jobId,
      String notes,
      @io.mateu.uidl.annotations.FileUpload(accept = "image/*", maxBytes = 5_000_000) String photo,
      @io.mateu.uidl.annotations.FileUpload(storage = "elsewhere") String sketch) {}

  /** A store that keeps nothing: what the fixture's uploads go to. */
  public static class PhotoStorage implements io.mateu.uidl.interfaces.FileStorage {
    @Override
    public io.mateu.uidl.data.StoredFile store(
        io.mateu.uidl.data.IncomingFile file, HttpRequest httpRequest) {
      return new io.mateu.uidl.data.StoredFile("f1", file.name(), file.contentType(), 0, null);
    }
  }

  /** A record keyed by a server-assigned number: cannot be created offline. */
  public record Reading(Long id, String value) {}

  public static final Map<String, Job> JOBS = new LinkedHashMap<>();
  public static final Map<String, Part> PARTS = new LinkedHashMap<>();
  public static final List<Reading> READINGS = new ArrayList<>();
  public static final List<Inspection> INSPECTIONS = new ArrayList<>();

  public static final String J1 = "0190a8a8-0000-7000-8000-000000000001";
  public static final String J2 = "0190a8a8-0000-7000-8000-000000000002";
  public static final String J3 = "0190a8a8-0000-7000-8000-000000000003";

  public static void reset() {
    JOBS.clear();
    JOBS.put(J1, new Job(J1, "Fix pump", "Acme", Status.OPEN, 2, "Owes us money", "ana", 3));
    JOBS.put(J2, new Job(J2, "Replace filter", "Globex", Status.IN_PROGRESS, 1, null, "ana", 0));
    JOBS.put(J3, new Job(J3, "Inspect boiler", "Initech", Status.DONE, 3, null, "bob", 1));
    PARTS.clear();
    PARTS.put("p1", new Part("p1", "Valve", 12.5));
    PARTS.put("p2", new Part("p2", "Filter", 4));
    READINGS.clear();
    INSPECTIONS.clear();
  }

  public static final CrudStore<Job> JOB_STORE =
      new CrudStore<>() {
        @Override
        public Optional<Job> findById(String id) {
          return Optional.ofNullable(JOBS.get(id));
        }

        @Override
        public String save(Job entity) {
          JOBS.put(entity.id(), entity);
          return entity.id();
        }

        @Override
        public List<Job> findAll() {
          return new ArrayList<>(JOBS.values());
        }

        @Override
        public void deleteAllById(List<String> ids) {
          ids.forEach(JOBS::remove);
        }
      };

  public static final CrudStore<Part> PART_STORE =
      new CrudStore<>() {
        @Override
        public Optional<Part> findById(String id) {
          return Optional.ofNullable(PARTS.get(id));
        }

        @Override
        public String save(Part entity) {
          PARTS.put(entity.id(), entity);
          return entity.id();
        }

        @Override
        public List<Part> findAll() {
          return new ArrayList<>(PARTS.values());
        }

        @Override
        public void deleteAllById(List<String> ids) {
          ids.forEach(PARTS::remove);
        }
      };

  @Title("Jobs")
  @Offline(dataset = "jobs")
  public static class Jobs extends AutoCrud<Job> {
    @Override
    public CrudStore<Job> store() {
      return JOB_STORE;
    }
  }

  @Title("Parts")
  @Offline(dataset = "parts")
  public static class Parts extends AutoCrud<Part> {
    @Override
    public CrudStore<Part> store() {
      return PART_STORE;
    }
  }

  @UI("")
  @Title("Field service")
  public static class Shell {
    @Menu Jobs jobs;
    @Menu Parts parts;
  }

  @OfflineDataset(name = "jobs", direction = SyncDirection.BOTH, keepFor = "7d")
  public static class JobsSync extends CrudStoreSyncSource<Job> {
    public JobsSync() {
      super(Job.class, JOB_STORE);
    }
  }

  @OfflineDataset(name = "parts", direction = SyncDirection.DOWN)
  public static class PartsSync extends CrudStoreSyncSource<Part> {
    public PartsSync() {
      super(Part.class, PART_STORE);
    }
  }

  @OfflineDataset(
      name = "readings",
      direction = SyncDirection.UP,
      conflicts = ConflictPolicy.SERVER_WINS)
  public static class ReadingsSync implements SyncSource<Reading> {
    @Override
    public Class<Reading> type() {
      return Reading.class;
    }

    @Override
    public PushOutcome push(RecordChange<Reading> change, HttpRequest httpRequest) {
      READINGS.add(change.record());
      return PushOutcome.accepted(null, change.record());
    }
  }

  @OfflineDataset(
      name = "inspections",
      direction = SyncDirection.UP,
      fileFields = {"photo", "sketch"})
  public static class InspectionsSync implements SyncSource<Inspection> {
    @Override
    public Class<Inspection> type() {
      return Inspection.class;
    }

    @Override
    public PushOutcome push(RecordChange<Inspection> change, HttpRequest httpRequest) {
      INSPECTIONS.add(change.record());
      return PushOutcome.accepted(null, change.record());
    }
  }

  /** Only managers may hold it. */
  @EyesOnly(roles = "manager")
  @OfflineDataset(name = "payroll", direction = SyncDirection.DOWN)
  public static class PayrollSync implements SyncSource<Part> {
    @Override
    public Class<Part> type() {
      return Part.class;
    }

    @Override
    public SyncPage<Part> pull(String cursor, int limit, HttpRequest httpRequest) {
      return SyncPage.full(List.of(new Part("x", "Salary", 1000)), "c");
    }
  }

  public static List<Object> sources() {
    return List.of(
        new JobsSync(),
        new PartsSync(),
        new ReadingsSync(),
        new InspectionsSync(),
        new PayrollSync(),
        new PhotoStorage());
  }
}
