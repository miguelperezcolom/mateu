package io.mateu.sample1.pages;

import io.mateu.core.infra.declarative.orchestrators.crud.AutoCrud;
import io.mateu.uidl.annotations.ListToolbarButton;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.annotations.Toolbar;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.annotations.ViewToolbarButton;
import io.mateu.uidl.data.Message;
import io.mateu.uidl.interfaces.CrudStore;
import io.mateu.uidl.interfaces.Identifiable;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;

/**
 * A crud whose first column is a date, with a button of its own on the listing and on the record
 * (e2e/tests/journeys/record-polish.spec.ts).
 */
@UI("/polish/departures")
@Title("Departures")
public class DeparturesPolish extends AutoCrud<DeparturesPolish.Departure> {

  public record Departure(String id, LocalDate day, LocalDate back, String destination)
      implements Identifiable {}

  private static final List<Departure> DEPARTURES =
      List.of(
          new Departure("D-1", LocalDate.of(2027, 5, 3), LocalDate.of(2027, 5, 10), "Lisbon"),
          new Departure("D-2", LocalDate.of(2027, 12, 24), LocalDate.of(2028, 1, 2), "Oslo"));

  @Override
  public CrudStore<Departure> store() {
    return new CrudStore<>() {
      @Override
      public Optional<Departure> findById(String id) {
        return DEPARTURES.stream().filter(d -> d.id().equals(id)).findFirst();
      }

      @Override
      public String save(Departure departure) {
        return departure.id();
      }

      @Override
      public List<Departure> findAll() {
        return DEPARTURES;
      }

      @Override
      public void deleteAllById(List<String> ids) {}
    };
  }

  @ListToolbarButton(rowsSelectedRequired = false)
  @Toolbar(busyLabel = "Confirming…")
  public Message confirmAll() throws InterruptedException {
    Thread.sleep(2000);
    return Message.success("Confirmed");
  }

  @ViewToolbarButton
  @Toolbar(busyLabel = "Sending…")
  public Message resend(Departure departure) throws InterruptedException {
    Thread.sleep(2000);
    return Message.success("Sent");
  }

  @ViewToolbarButton(confirmationRequired = true)
  public Message callOff(Departure departure) {
    return Message.success("Called off");
  }
}
