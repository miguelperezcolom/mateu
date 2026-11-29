package io.mateu.demo.fieldservice;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import io.mateu.test.MateuTest;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** What a technician's phone holds and what the server does with what it sends. */
class OfflineManifestTest {

  MateuTest mateu;

  @BeforeEach
  void start() {
    mateu = MateuTest.builder().ui(Shell.class).bean(new PhotoStorage()).start();
  }

  @AfterEach
  void stop() {
    mateu.close();
  }

  @Test
  @SuppressWarnings("unchecked")
  void thePhoneHoldsWhatOfflineYamlSays() {
    var phone = mateu.device(Shell.class);
    var manifest = phone.manifest();
    var datasets = (List<Map<String, Object>>) manifest.get("datasets");
    assertEquals(
        List.of("products", "work-orders", "inspections", "parts"),
        datasets.stream().map(d -> d.get("name")).toList());
    assertEquals(30, phone.pull("products").size());
    assertEquals(15, phone.pull("work-orders").size());
  }

  @Test
  void aChangeMadeOfflineIsStored() {
    var phone = mateu.device(Shell.class);
    phone.pull("work-orders");
    var id = Stores.uuid("work-order-3");
    var answer = phone.update("work-orders", id, Map.of("status", "DONE"), 0);
    assertEquals("accepted", answer.get("result"));
    assertEquals(WorkOrderStatus.DONE, Stores.WORK_ORDERS.findById(id).orElseThrow().getStatus());
    // a second change from the same, now old, copy is a conflict
    assertEquals("conflict", phone.update("work-orders", id, Map.of("notes", "x"), 0).get("result"));
  }

  @Test
  @SuppressWarnings("unchecked")
  void theInspectionsLookupIsAnsweredOnThePhone() {
    var pack = mateu.device(Shell.class).pack("/inspections");
    var lookups = (Map<String, Map<String, Object>>) pack.get("lookups");
    assertEquals("work-orders", lookups.get("workOrderId").get("dataset"));
    assertTrue(((List<String>) pack.get("offlineActions")).contains("create"));
  }

  @Test
  void anInspectionsPhotoTakenOfflineIsUploadedWithATicketAskedAtSyncTime() {
    var phone = mateu.device(Shell.class);
    var ticket = phone.uploadTicket("inspections", "photo", 1);
    assertEquals("/mateu/v3/upload", ticket.get("uploadUrl"));
    assertEquals("image/*", ticket.get("accept"));
    assertTrue(((String) ticket.get("ticket")).contains("."));
    var workOrder = Stores.uuid("work-order-3");
    // the device still holding its own reference: the server cannot read it
    var notYet =
        phone.create(
            "inspections",
            Map.of(
                "workOrderId", workOrder,
                "readings", "1.5 bar",
                "photo", "mateu-local-file:p1?name=boiler.jpg&type=image%2Fjpeg&size=3"));
    assertEquals("rejected", notYet.get("result"));
    assertEquals(
        Map.of("photo", "This file has not been uploaded."), notYet.get("fieldErrors"));
    // once uploaded, the stored file's value
    var uploaded =
        phone.create(
            "inspections",
            Map.of(
                "workOrderId", workOrder,
                "readings", "1.5 bar",
                "photo", "mateu-file:f1?name=boiler.jpg&type=image%2Fjpeg&size=3"));
    assertEquals("accepted", uploaded.get("result"));
  }
}
