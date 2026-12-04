package io.mateu.savedviews.jdbc;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import io.mateu.uidl.data.SavedListingView;
import java.util.List;
import java.util.Map;
import org.h2.jdbcx.JdbcDataSource;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

class JdbcSavedViewStoreTest {

  static int db;
  JdbcSavedViewStore store;
  JdbcDataSource dataSource;

  @BeforeEach
  void freshDatabase() {
    dataSource = new JdbcDataSource();
    dataSource.setURL("jdbc:h2:mem:sv" + (++db) + ";DB_CLOSE_DELAY=-1");
    store = new JdbcSavedViewStore(dataSource);
    store.createTableIfMissing();
  }

  @Test
  void keepsTheViewsOfEachOwnerAndListing() throws InterruptedException {
    store.save(
        "ana", "/orders", new SavedListingView("Open", Map.of("status", List.of("OPEN")), false));
    Thread.sleep(2);
    store.save("ana", "/orders", new SavedListingView("Big", Map.of("total_from", 1000), false));
    store.save("bob", "/orders", new SavedListingView("Bob's", Map.of("searchText", "x"), false));
    store.save("ana", "/invoices", new SavedListingView("Unpaid", Map.of("paid", false), false));

    var ana = store.list("ana", "/orders");
    assertThat(ana).extracting(SavedListingView::name).containsExactly("Open", "Big");
    assertThat(ana.get(0).values()).isEqualTo(Map.of("status", List.of("OPEN")));
    assertThat(ana.get(1).values()).isEqualTo(Map.of("total_from", 1000));
    assertThat(store.list("bob", "/orders"))
        .extracting(SavedListingView::name)
        .containsExactly("Bob's");
    assertThat(store.list("ana", "/invoices").get(0).values()).isEqualTo(Map.of("paid", false));
    assertThat(store.list("nobody", "/orders")).isEmpty();
  }

  @Test
  void replacesByNameAndKeepsOnePreferredView() {
    store.save("ana", "/orders", new SavedListingView("A", Map.of("a", 1), true));
    store.save("ana", "/orders", new SavedListingView("B", Map.of("b", 2), true));
    assertThat(store.list("ana", "/orders"))
        .extracting(SavedListingView::preferred)
        .containsExactly(false, true);
    store.save("ana", "/orders", new SavedListingView("A", Map.of("a", 3), false));
    var views = store.list("ana", "/orders");
    assertThat(views).hasSize(2);
    assertThat(views.get(0).values()).isEqualTo(Map.of("a", 3));

    store.setPreferred("ana", "/orders", "A");
    assertThat(store.list("ana", "/orders"))
        .extracting(SavedListingView::preferred)
        .containsExactly(true, false);
    store.setPreferred("ana", "/orders", null);
    assertThat(store.list("ana", "/orders"))
        .extracting(SavedListingView::preferred)
        .containsExactly(false, false);

    store.delete("ana", "/orders", "A");
    assertThat(store.list("ana", "/orders"))
        .extracting(SavedListingView::name)
        .containsExactly("B");
  }

  @Test
  void theTableIsCreatedOnceAndItsNameIsChecked() {
    store.createTableIfMissing();
    var other = new JdbcSavedViewStore(dataSource, "my_views");
    other.createTableIfMissing();
    other.save("ana", "/x", new SavedListingView("V", Map.of("k", "v"), false));
    assertThat(store.list("ana", "/x")).isEmpty();
    assertThatThrownBy(() -> new JdbcSavedViewStore(dataSource, "views; DROP TABLE x"))
        .isInstanceOf(IllegalArgumentException.class);
    assertThat(store.ddl("PostgreSQL")).contains("view_values TEXT");
    assertThat(store.ddl("Oracle")).contains("view_values CLOB");
    assertThat(store.ddl("MySQL")).contains("MEDIUMTEXT");
  }
}
