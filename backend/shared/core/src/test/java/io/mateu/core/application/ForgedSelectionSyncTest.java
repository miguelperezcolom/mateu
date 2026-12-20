package io.mateu.core.application;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.mateu.core.infra.declarative.orchestrators.crud.AutoCrud;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.annotations.ListToolbarButton;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.Message;
import io.mateu.uidl.interfaces.CrudStore;
import io.mateu.uidl.interfaces.Identifiable;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * The rows a crud's bulk action acts on are the STORED ones the selection names, not what the
 * browser posted.
 *
 * <p>The selection travels in the component state ({@code crud_selected_items}) as whole rows. The
 * server re-check of a button's {@code enabledWhen} over {@code selection} and the {@code
 * List<Row>} handed to the method both read those rows as posted: a row carrying a real id and
 * values of the caller's choosing ({@code status: DRAFT} on a paid invoice, another total)
 * satisfied the rule and reached the method as if it were the record.
 */
class ForgedSelectionSyncTest {

  public static class Invoice implements Identifiable {
    public String id;
    public String customer;
    public String status;
    public int total;
    // a field of the row spelt like one of the browser's own marks (_rowNumber…)
    public String _note = "stored";

    public Invoice() {}

    Invoice(String id, String customer, String status, int total) {
      this.id = id;
      this.customer = customer;
      this.status = status;
      this.total = total;
    }

    @Override
    public String id() {
      return id;
    }
  }

  static final java.util.concurrent.atomic.AtomicReference<String> FAILING =
      new java.util.concurrent.atomic.AtomicReference<>();
  static final java.util.concurrent.atomic.AtomicBoolean BROKEN =
      new java.util.concurrent.atomic.AtomicBoolean();
  static final java.util.concurrent.atomic.AtomicInteger LOOKUPS =
      new java.util.concurrent.atomic.AtomicInteger();

  static final List<Invoice> INVOICES = new ArrayList<>();
  static List<Invoice> cancelled;
  static List<Invoice> exported;

  @UI("/forged-selection")
  public static class Invoices extends AutoCrud<Invoice> {
    @Override
    public CrudStore<Invoice> store() {
      return new CrudStore<>() {
        @Override
        public Optional<Invoice> findById(String id) {
          LOOKUPS.incrementAndGet();
          if (id.equals(FAILING.get())) {
            throw new IllegalArgumentException("not an id of this store: " + id);
          }
          if (BROKEN.get()) {
            throw new IllegalStateException("the database is down");
          }
          return INVOICES.stream().filter(invoice -> invoice.id().equals(id)).findFirst();
        }

        @Override
        public String save(Invoice entity) {
          return entity.id();
        }

        @Override
        public List<Invoice> findAll() {
          return INVOICES;
        }

        @Override
        public void deleteAllById(List<String> selectedIds) {}
      };
    }

    @ListToolbarButton(
        enabledWhen = "selection[0].status == 'DRAFT'",
        disabledReason = "Only drafts can be cancelled")
    public Message cancel(List<Invoice> selection) {
      cancelled = selection;
      return new Message("cancelled");
    }

    @ListToolbarButton
    public Message export(List<Invoice> selection) {
      exported = selection;
      return new Message("exported");
    }
  }

  static TestMateu mateu;
  private static final ObjectMapper JSON = new ObjectMapper().findAndRegisterModules();

  @BeforeAll
  static void boot() {
    mateu = TestMateu.withUis(Invoices.class);
  }

  @AfterAll
  static void shutdown() {
    mateu.close();
  }

  @BeforeEach
  void seed() {
    INVOICES.clear();
    INVOICES.add(new Invoice("i1", "Acme", "DRAFT", 100));
    INVOICES.add(new Invoice("i2", "Globex", "PAID", 250));
    cancelled = null;
    exported = null;
  }

  private static String run(String action, List<Map<String, Object>> selection) {
    try {
      return JSON.valueToTree(
              mateu.run(
                  RunActionRqDto.builder()
                      .route("/forged-selection")
                      .consumedRoute("/forged-selection")
                      .serverSideType(Invoices.class.getName())
                      .actionId(action)
                      .initiatorComponentId("x")
                      .componentState(Map.of("crud_selected_items", selection))
                      .parameters(Map.of())
                      .build()))
          .toString();
    } catch (RuntimeException refused) {
      return "REFUSED " + refused.getMessage();
    }
  }

  @Test
  void theRuleIsCheckedAgainstTheStoredRowNotThePostedOne() {
    var answer =
        run(
            "action-on-row-cancel",
            List.of(Map.of("id", "i2", "customer", "Globex", "status", "DRAFT")));
    assertThat(cancelled).as("a paid invoice posted as a draft: %s", answer).isNull();
    assertThat(answer).contains("Only drafts can be cancelled");
  }

  @Test
  void aSelectionTheRuleHoldsForStillRuns() {
    run("action-on-row-cancel", List.of(Map.of("id", "i1", "customer", "Acme", "status", "DRAFT")));
    assertThat(cancelled).extracting(Invoice::id).containsExactly("i1");
  }

  @Test
  void theMethodReceivesTheStoredRows() {
    run(
        "action-on-row-export",
        List.of(
            Map.of("id", "i2", "customer", "Forged", "status", "DRAFT", "total", 999_999),
            Map.of("id", "i1")));
    assertThat(exported).extracting(Invoice::id).containsExactly("i2", "i1");
    assertThat(exported).extracting(invoice -> invoice.customer).containsExactly("Globex", "Acme");
    assertThat(exported).extracting(invoice -> invoice.total).containsExactly(250, 100);
    assertThat(exported).extracting(invoice -> invoice.status).containsExactly("PAID", "DRAFT");
  }

  @Test
  void aRowNamedTwiceIsSelectedOnce() {
    run(
        "action-on-row-export",
        List.of(Map.of("id", "i1"), Map.of("id", "i2"), Map.of("id", "i1", "customer", "Again")));
    assertThat(exported).extracting(Invoice::id).containsExactly("i1", "i2");
  }

  @Test
  void aMarkTheBrowserAddsNeverReplacesAStoredValue() {
    // the client's own keys (_rowNumber…) ride along; one spelt like a field of the row does not
    run("action-on-row-export", List.of(Map.of("id", "i1", "_note", "forged", "_rowNumber", 3)));
    assertThat(exported).extracting(invoice -> invoice._note).containsExactly("stored");
  }

  @Test
  void anIdTheStoreRejectsIsNotSelected() {
    FAILING.set("bad");
    try {
      run("action-on-row-export", List.of(Map.of("id", "bad"), Map.of("id", "i1")));
    } finally {
      FAILING.set(null);
    }
    assertThat(exported).extracting(Invoice::id).containsExactly("i1");
  }

  @Test
  void aStoreThatFailsStopsTheActionInsteadOfRunningItOnThePostedRows() {
    BROKEN.set(true);
    String answer;
    try {
      answer = run("action-on-row-export", List.of(Map.of("id", "i2", "total", 999_999)));
    } finally {
      BROKEN.set(false);
    }
    assertThat(exported).as(answer).isNull();
  }

  @Test
  void aSelectionPastTheLimitIsRefusedBeforeTheStoreIsAsked() {
    var huge = new ArrayList<Map<String, Object>>();
    for (int i = 0; i < 10_001; i++) {
      huge.add(Map.of("id", "x" + i));
    }
    LOOKUPS.set(0);
    var answer = run("action-on-row-export", huge);
    assertThat(exported).isNull();
    assertThat(LOOKUPS.get()).isZero();
    assertThat(answer).contains("10000");
  }

  @Test
  void aRowTheStoreDoesNotHaveIsNotSelected() {
    run(
        "action-on-row-export",
        List.of(Map.of("id", "ghost", "customer", "Nobody", "total", 1), Map.of("id", "i1")));
    assertThat(exported).extracting(Invoice::id).containsExactly("i1");
  }
}
