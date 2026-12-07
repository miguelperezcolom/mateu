package io.mateu.core.application;

import static io.mateu.core.application.LayoutSyncTest.allMetadata;
import static org.assertj.core.api.Assertions.assertThat;

import io.mateu.core.infra.declarative.orchestrators.crud.AutoCrud;
import io.mateu.core.infra.declarative.orchestrators.editableview.AutoEditableView;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.PageDto;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.dtos.UIIncrementDto;
import io.mateu.uidl.annotations.PageWidth;
import io.mateu.uidl.annotations.PageWidthStyle;
import io.mateu.uidl.annotations.Section;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.annotations.Toc;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.annotations.Zone;
import io.mateu.uidl.annotations.Zones;
import io.mateu.uidl.interfaces.CrudStore;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.Identifiable;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

/**
 * A record page opened from a listing row (a crud's view / edit / new, an editable view) carries
 * what its class declares about its frame: {@code @Toc(false)} switches the section index off and
 * {@code @PageWidth} names the width. Before 3.0.22 those paths built the page without either, so
 * the index fell back to the auto heuristic and showed on a page that had turned it off (field
 * report on 3.0.19).
 */
class RecordPageTocSyncTest {

  @Toc(false)
  @PageWidth(PageWidthStyle.FULL_WIDTH)
  @Zones({@Zone(name = "left", width = "50%"), @Zone(name = "right", width = "50%")})
  public static class Ticket implements Identifiable {
    @Section(value = "General", zone = "left")
    public String id;

    @Section(value = "General", zone = "left")
    public String title;

    @Section(value = "Status", zone = "right")
    public String status;

    @Section(value = "Customer", zone = "left")
    public String customer;

    @Section(value = "Region", zone = "right")
    public String region;

    @Section(value = "Notes")
    public String notes;

    public Ticket() {}

    Ticket(String id, String title) {
      this.id = id;
      this.title = title;
    }

    @Override
    public String id() {
      return id;
    }
  }

  static final List<Ticket> TICKETS = List.of(new Ticket("1", "Printer on fire"));

  @UI("/toc-tickets")
  @Title("Tickets")
  public static class TicketsCrud extends AutoCrud<Ticket> {
    @Override
    public CrudStore<Ticket> store() {
      return new CrudStore<>() {
        @Override
        public Optional<Ticket> findById(String id) {
          return TICKETS.stream().filter(t -> t.id().equals(id)).findFirst();
        }

        @Override
        public String save(Ticket entity) {
          return entity.id();
        }

        @Override
        public List<Ticket> findAll() {
          return TICKETS;
        }

        @Override
        public void deleteAllById(List<String> selectedIds) {}
      };
    }
  }

  @UI("/toc-ticket-profile")
  public static class TicketProfile extends AutoEditableView<Ticket> {
    @Override
    public Ticket load(HttpRequest httpRequest) {
      return TICKETS.get(0);
    }

    @Override
    public void persist(Ticket entity, HttpRequest httpRequest) {}
  }

  static TestMateu mateu;

  @BeforeAll
  static void boot() {
    mateu = TestMateu.withUis(TicketsCrud.class, TicketProfile.class);
  }

  @AfterAll
  static void shutdown() {
    mateu.close();
  }

  private static PageDto page(String route, String consumed, Class<?> type) {
    UIIncrementDto increment =
        mateu.run(
            RunActionRqDto.builder()
                .route(route)
                .consumedRoute(consumed)
                .serverSideType(type.getName())
                .actionId("")
                .initiatorComponentId("t_app")
                .componentState(Map.of())
                .build());
    return allMetadata(increment, PageDto.class).get(0);
  }

  @Test
  void theRecordViewOpenedFromARowKeepsItsDeclaredTocAndWidth() {
    var page = page("/toc-tickets/1", "/toc-tickets", TicketsCrud.class);
    assertThat(page.toc()).isFalse();
    assertThat(page.pageWidth()).isEqualTo("fullWidth");
  }

  @Test
  void theEditorAndTheCreationFormKeepThemToo() {
    var edit = page("/toc-tickets/1/edit", "/toc-tickets", TicketsCrud.class);
    assertThat(edit.toc()).isFalse();
    assertThat(edit.pageWidth()).isEqualTo("fullWidth");
    var creation = page("/toc-tickets/new", "/toc-tickets", TicketsCrud.class);
    assertThat(creation.toc()).isFalse();
    assertThat(creation.pageWidth()).isEqualTo("fullWidth");
  }

  @Test
  void anEditableViewKeepsTheViewsDeclaration() {
    var page = page("/toc-ticket-profile", "/toc-ticket-profile", TicketProfile.class);
    assertThat(page.toc()).isFalse();
    assertThat(page.pageWidth()).isEqualTo("fullWidth");
  }
}
