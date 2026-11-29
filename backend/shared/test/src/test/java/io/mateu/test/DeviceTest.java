package io.mateu.test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import io.mateu.core.infra.offline.CrudStoreSyncSource;
import io.mateu.test.fixtures.Product;
import io.mateu.test.fixtures.ProductStore;
import io.mateu.test.fixtures.Shell;
import io.mateu.uidl.offline.OfflineDataset;
import io.mateu.uidl.offline.SyncDirection;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** A simulated device pulls an app's offline dataset and pushes the changes made offline. */
class DeviceTest {

  @OfflineDataset(name = "products", direction = SyncDirection.BOTH)
  public static class ProductsSync extends CrudStoreSyncSource<Product> {
    public ProductsSync(ProductStore store) {
      super(Product.class, store);
    }
  }

  ProductStore store;
  MateuTest mateu;

  @BeforeEach
  void start() {
    store = new ProductStore();
    mateu = MateuTest.builder().ui(Shell.class).bean(store).bean(new ProductsSync(store)).start();
  }

  @AfterEach
  void stop() {
    mateu.close();
  }

  @Test
  @SuppressWarnings("unchecked")
  void theDeviceHoldsWhatTheManifestSays() {
    var phone = mateu.device(Shell.class);
    var datasets = (List<Map<String, Object>>) phone.manifest().get("datasets");
    assertEquals("products", datasets.get(0).get("name"));
    assertEquals(4, phone.pull("products").size());
    // nothing changed since: the next pull answers nothing
    assertEquals(0, phone.pull("products").size());
  }

  @Test
  void theDevicesChangesReachTheStore() {
    var phone = mateu.device(Shell.class);
    phone.pull("products");
    var updated = phone.update("products", "P-002", Map.of("name", "Burr grinder"), null);
    assertEquals("accepted", updated.get("result"));
    assertEquals("Burr grinder", store.findById("P-002").orElseThrow().name());

    var rejected = phone.update("products", "P-002", Map.of("name", ""), null);
    assertEquals("rejected", rejected.get("result"));

    assertEquals("accepted", phone.delete("products", "P-004", null).get("result"));
    assertTrue(store.findById("P-004").isEmpty());
  }
}
