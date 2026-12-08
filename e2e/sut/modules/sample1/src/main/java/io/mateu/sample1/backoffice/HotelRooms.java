package io.mateu.sample1.backoffice;

import io.mateu.core.infra.declarative.orchestrators.crud.AutoCrud;
import io.mateu.uidl.annotations.RecordPage;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.interfaces.CrudStore;
import io.mateu.uidl.interfaces.Identifiable;
import jakarta.validation.constraints.NotEmpty;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentSkipListMap;

/**
 * The hotel's room types, a record page EDITED IN PLACE (design/backoffice-components.md A1): a
 * row opens the room's page as its edit form — Save and Reload in its toolbar, the unsaved-changes
 * guard on — with no read-only view and no Edit hop.
 */
@UI("/backoffice/rooms")
@Title("Rooms")
@RecordPage(editInPlace = true)
public class HotelRooms extends AutoCrud<HotelRooms.Room> {

  public record Room(String id, @NotEmpty String name, int beds) implements Identifiable {
    @Override
    public String toString() {
      return name;
    }
  }

  static final Map<String, Room> ROOMS = new ConcurrentSkipListMap<>();

  static {
    for (var r : List.of(new Room("R-01", "Double", 2), new Room("R-02", "Suite", 4))) {
      ROOMS.put(r.id(), r);
    }
  }

  @Override
  public CrudStore<Room> store() {
    return new CrudStore<>() {
      @Override
      public Optional<Room> findById(String id) {
        return Optional.ofNullable(ROOMS.get(id));
      }

      @Override
      public String save(Room entity) {
        ROOMS.put(entity.id(), entity);
        return entity.id();
      }

      @Override
      public List<Room> findAll() {
        return List.copyOf(ROOMS.values());
      }

      @Override
      public void deleteAllById(List<String> ids) {
        ids.forEach(ROOMS::remove);
      }
    };
  }
}
