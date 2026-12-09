package io.mateu.core.infra.offline;

import static io.mateu.core.infra.offline.OfflineSyncSyncTest.list;
import static org.assertj.core.api.Assertions.assertThat;

import io.mateu.core.infra.WireMapper;
import io.mateu.core.infra.declarative.orchestrators.crud.AutoCrud;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.annotations.Lookup;
import io.mateu.uidl.annotations.Menu;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.ListingData;
import io.mateu.uidl.data.Option;
import io.mateu.uidl.data.Pageable;
import io.mateu.uidl.interfaces.CrudStore;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.Identifiable;
import io.mateu.uidl.interfaces.LookupOptionsSupplier;
import io.mateu.uidl.offline.OfflineManifest;
import io.mateu.uidl.offline.OfflineManifest.Dataset;
import io.mateu.uidl.offline.OfflineManifestSupplier;
import io.mateu.uidl.offline.Preload;
import java.net.URLClassLoader;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.function.Supplier;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/**
 * Where an app's offline manifest comes from: {@code specs/ui/offline.yaml} (authored, wins), the
 * app class's {@link OfflineManifestSupplier}, and the per-class annotations — and the lookups an
 * offline screen's records hold, answered from a dataset that covers them.
 */
class OfflineManifestSourcesSyncTest {

  public record Customer(String id, String name, String city) implements Identifiable {}

  public record Visit(
      String id,
      String title,
      @Lookup(search = CustomerLookup.class) String customerId,
      @Lookup(search = SiteLookup.class) String siteId,
      @io.mateu.uidl.annotations.RestOptions(source = "customers") String billTo,
      @io.mateu.uidl.annotations.RestOptions(source = "regions") String region)
      implements Identifiable {}

  public static class CustomerLookup implements LookupOptionsSupplier {
    @Override
    public ListingData<Option> search(
        String fieldName, String searchText, Pageable pageable, HttpRequest httpRequest) {
      return ListingData.of(List.of());
    }
  }

  public static class SiteLookup extends CustomerLookup {}

  static final List<Customer> CUSTOMERS =
      List.of(new Customer("c1", "Acme", "Palma"), new Customer("c2", "Globex", "Inca"));
  static final List<Visit> VISITS =
      new ArrayList<>(List.of(new Visit("v1", "Yearly", "c1", null, null, null)));

  static <T extends Identifiable> CrudStore<T> storeOf(Supplier<List<T>> rows) {
    return new CrudStore<>() {
      @Override
      public Optional<T> findById(String id) {
        return rows.get().stream().filter(r -> r.id().equals(id)).findFirst();
      }

      @Override
      public String save(T entity) {
        return entity.id();
      }

      @Override
      public List<T> findAll() {
        return rows.get();
      }

      @Override
      public void deleteAllById(List<String> ids) {}
    };
  }

  @Title("Customers")
  public static class Customers extends AutoCrud<Customer> {
    @Override
    public CrudStore<Customer> store() {
      return storeOf(() -> CUSTOMERS);
    }
  }

  @Title("Visits")
  public static class Visits extends AutoCrud<Visit> {
    @Override
    public CrudStore<Visit> store() {
      return storeOf(() -> VISITS);
    }
  }

  /** An app saying, in code, what it takes offline. */
  @UI("/field")
  @Title("Field")
  public static class FieldApp implements OfflineManifestSupplier {
    @Menu Visits visits;
    @Menu Customers customers;

    @Override
    public OfflineManifest offline() {
      return OfflineManifest.builder()
          .dataset(
              Dataset.down("customers", Customers.class)
                  .preload(Preload.WIFI_ONLY)
                  .covers(CustomerLookup.class))
          .dataset(Dataset.both("visits", Visits.class).keepFor("12h"))
          .screen("/visits", "visits")
          .screen("/customers", "customers")
          .build();
    }
  }

  static TestMateu mateu;

  @BeforeAll
  static void boot() {
    OfflineManifests.reset();
    mateu =
        TestMateu.withUisAndBeans(
            OfflineFixtures.sources(), OfflineFixtures.Shell.class, FieldApp.class);
  }

  @AfterAll
  static void shutdown() {
    mateu.close();
    OfflineManifests.reset();
  }

  static Map<String, Object> call(
      Class<?> app, String baseUrl, String actionId, Map<String, Object> parameters) {
    var answer =
        mateu.runAt(
            baseUrl,
            RunActionRqDto.builder()
                .route("")
                .consumedRoute("")
                .serverSideType(app.getName())
                .actionId(actionId)
                .initiatorComponentId("app")
                .componentState(Map.of())
                .parameters(parameters)
                .build());
    @SuppressWarnings("unchecked")
    var json = (Map<String, Object>) WireMapper.shared().convertValue(answer, Map.class);
    @SuppressWarnings("unchecked")
    var fragments = (List<Map<String, Object>>) json.get("fragments");
    @SuppressWarnings("unchecked")
    var data = (Map<String, Object>) fragments.get(0).get("data");
    @SuppressWarnings("unchecked")
    var value = (Map<String, Object>) data.values().iterator().next();
    return value;
  }

  @Test
  void theAppClassSaysWhatGoesOfflineAndNothingOfAnotherMountTravels() {
    var manifest = call(FieldApp.class, "/field", OfflineActions.MANIFEST, Map.of());
    assertThat(list(manifest, "datasets"))
        .extracting(d -> d.get("name"))
        .containsExactly("customers", "visits");
    var customers = list(manifest, "datasets").get(0);
    assertThat(customers)
        .containsEntry("direction", "down")
        .containsEntry("preload", "wifiOnly")
        .containsEntry("canCreateOffline", false);
    assertThat(list(manifest, "datasets").get(1))
        .containsEntry("keepForSeconds", 43200L)
        .containsEntry("canCreateOffline", true);
    assertThat(list(manifest, "routes"))
        .containsExactly(
            Map.of("route", "/visits", "dataset", "visits"),
            Map.of("route", "/customers", "dataset", "customers"));
  }

  @Test
  void anAutoCrudNamedAsSourceIsServedByItsStore() {
    var page = call(FieldApp.class, "/field", OfflineActions.PULL, Map.of("dataset", "customers"));
    assertThat(list(page, "upserts"))
        .extracting(r -> r.get("name"))
        .containsExactly("Acme", "Globex");
  }

  @Test
  @SuppressWarnings("unchecked")
  void aLookupACoveringDatasetAnswersIsNamedInThePack() {
    var pack = call(FieldApp.class, "/field", OfflineActions.PACK, Map.of("route", "/visits"));
    var lookups = (Map<String, Map<String, Object>>) pack.get("lookups");
    assertThat(lookups).containsOnlyKeys("customerId", "billTo");
    assertThat(lookups.get("billTo")).containsEntry("dataset", "customers");
    assertThat(lookups.get("customerId"))
        .containsEntry("dataset", "customers")
        .containsEntry("labelField", "name");
    assertThat((List<String>) lookups.get("customerId").get("searchable")).contains("name", "city");
    // siteId: no dataset covers it — reported at startup, absent here
    assertThat(OfflineManifests.lookups(Visit.class, OfflineManifests.of(FieldApp.class, "/field")))
        .containsEntry("siteId", null)
        .containsEntry("region", null);
  }

  @Test
  void offlineYamlWinsAndNarrowsTheAppsDatasets(@TempDir Path dir) throws Exception {
    var specs = dir.resolve("specs/ui");
    Files.createDirectories(specs);
    Files.writeString(
        specs.resolve("offline.yaml"),
        """
        type: Offline
        mount: /
        datasets:
          - name: jobs
            direction: both
            source: io.mateu.core.infra.offline.OfflineFixtures$Jobs
            conflicts: serverWins
            preload: onDemand
            keepFor: 2d
        screens:
          - route: /jobs
            dataset: jobs
        """);
    var thread = Thread.currentThread();
    var previous = thread.getContextClassLoader();
    try (var loader = new URLClassLoader(new java.net.URL[] {dir.toUri().toURL()}, previous)) {
      thread.setContextClassLoader(loader);
      OfflineManifests.reset();
      var manifest = call(OfflineFixtures.Shell.class, "", OfflineActions.MANIFEST, Map.of());
      // the authored jobs + parts, which a screen of the app (its menu) still names
      assertThat(list(manifest, "datasets"))
          .extracting(d -> d.get("name"))
          .containsExactly("jobs", "parts");
      assertThat(list(manifest, "datasets").get(0))
          .containsEntry("conflicts", "serverWins")
          .containsEntry("preload", "onDemand")
          .containsEntry("keepForSeconds", 172800L);
    } finally {
      thread.setContextClassLoader(previous);
      OfflineManifests.reset();
    }
  }

  @Test
  void theYamlFileReadsWireAndJavaSpellings() {
    assertThat(OfflineManifests.enumOf(Preload.class, "wifiOnly")).isEqualTo(Preload.WIFI_ONLY);
    assertThat(OfflineManifests.enumOf(Preload.class, "WIFI_ONLY")).isEqualTo(Preload.WIFI_ONLY);
    assertThat(OfflineManifests.enumOf(Preload.class, "nope")).isNull();
    assertThat(OfflineManifests.wire(io.mateu.uidl.offline.ConflictPolicy.MERGE_FIELDS))
        .isEqualTo("mergeFields");
    assertThat(OfflineActions.seconds("PT1H")).isEqualTo(3600L);
    assertThat(OfflineActions.seconds("30m")).isEqualTo(1800L);
    assertThat(OfflineActions.seconds("soon")).isNull();
  }
}
