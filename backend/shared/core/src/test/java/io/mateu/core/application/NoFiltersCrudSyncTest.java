package io.mateu.core.application;

import static org.assertj.core.api.Assertions.assertThat;

import io.mateu.core.infra.declarative.orchestrators.crud.AutoCrud;
import io.mateu.core.infra.declarative.orchestrators.crud.FilteredAutoCrud;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.CrudlDto;
import io.mateu.dtos.FormFieldDto;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.NoFilters;
import io.mateu.uidl.interfaces.CrudStore;
import io.mateu.uidl.interfaces.Identifiable;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.Test;

/**
 * {@code FilteredAutoCrud<NoFilters, Row>} offers no filters: it used to offer its rows' fields.
 */
class NoFiltersCrudSyncTest {

  public static class Line implements Identifiable {
    public String id;
    public String product;

    @Override
    public String id() {
      return id;
    }
  }

  static CrudStore<Line> none() {
    return new CrudStore<>() {
      @Override
      public Optional<Line> findById(String id) {
        return Optional.empty();
      }

      @Override
      public String save(Line entity) {
        return entity.id;
      }

      @Override
      public List<Line> findAll() {
        return List.of();
      }

      @Override
      public void deleteAllById(List<String> ids) {}
    };
  }

  @UI("/nf-none")
  public static class Unfiltered extends FilteredAutoCrud<NoFilters, Line> {
    @Override
    public CrudStore<Line> store() {
      return none();
    }
  }

  @UI("/nf-all")
  public static class Filtered extends AutoCrud<Line> {
    @Override
    public CrudStore<Line> store() {
      return none();
    }
  }

  @Test
  void a_crud_of_no_filters_offers_none() {
    try (var mateu = TestMateu.withUis(Unfiltered.class, Filtered.class)) {
      assertThat(filtersOf(mateu, "/nf-none", Unfiltered.class)).isEmpty();
      assertThat(filtersOf(mateu, "/nf-all", Filtered.class)).contains("product");
    }
    // what its page fixes (a record's id) still binds through the entity's own fields
    assertThat(new Unfiltered().filtersClass()).isEqualTo(Line.class);
  }

  private static List<String> filtersOf(TestMateu mateu, String route, Class<?> type) {
    var listings = new ArrayList<CrudlDto>();
    var answer =
        mateu.run(
            RunActionRqDto.builder()
                .route(route)
                .consumedRoute(route)
                .serverSideType(type.getName())
                .actionId("")
                .initiatorComponentId("c")
                .build());
    FieldKindsSyncTest.walk(answer.fragments().get(0).component(), CrudlDto.class, listings);
    assertThat(listings).hasSize(1);
    return listings.get(0).filters().stream().map(FormFieldDto::fieldId).toList();
  }
}
