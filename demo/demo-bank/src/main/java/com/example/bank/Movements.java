package com.example.bank;

import io.mateu.core.infra.declarative.orchestrators.crud.AutoCrud;
import io.mateu.uidl.annotations.ReadOnly;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.interfaces.CrudStore;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;

/**
 * The account's movements, read-only. Its filters (kind, date range, amount range) are what a saved
 * view keeps: save "Big card payments", star it, and the listing opens with it — in any browser,
 * because the views of a signed-in user live on the server (here in H2, through the optional
 * mateu-saved-views-jdbc store; see SavedViewsConfig).
 */
@Title("Movements")
@ReadOnly
public class Movements extends AutoCrud<Movement> {

  private static final List<Movement> MOVEMENTS = seed();

  @Override
  public CrudStore<Movement> store() {
    return new CrudStore<>() {
      @Override
      public Optional<Movement> findById(String id) {
        return MOVEMENTS.stream().filter(m -> m.id().equals(id)).findFirst();
      }

      @Override
      public String save(Movement movement) {
        throw new UnsupportedOperationException("Movements are read-only");
      }

      @Override
      public List<Movement> findAll() {
        return MOVEMENTS;
      }

      @Override
      public void deleteAllById(List<String> ids) {
        throw new UnsupportedOperationException("Movements are read-only");
      }
    };
  }

  private static List<Movement> seed() {
    String[] concepts = {"Supermarket", "Rent", "Electricity", "Salary", "Restaurant", "Gym", "Books", "Train tickets"};
    Movement.MovementKind[] kinds = {
      Movement.MovementKind.CARD, Movement.MovementKind.TRANSFER, Movement.MovementKind.DIRECT_DEBIT,
      Movement.MovementKind.SALARY, Movement.MovementKind.CARD, Movement.MovementKind.DIRECT_DEBIT,
      Movement.MovementKind.CARD, Movement.MovementKind.CARD
    };
    double[] amounts = {-84.30, -950.00, -61.12, 2450.00, -132.50, -39.90, -27.45, -214.80};
    var list = new ArrayList<Movement>();
    LocalDate day = LocalDate.of(2026, 12, 1);
    for (int i = 0; i < 48; i++) {
      int k = i % concepts.length;
      list.add(new Movement(String.valueOf(i + 1), day.minusDays(i * 2L), concepts[k], kinds[k], amounts[k] * (1 + (i % 5) / 10.0)));
    }
    return List.copyOf(list);
  }
}
