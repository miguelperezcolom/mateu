package io.mateu.core.application;

import static io.mateu.core.application.LayoutSyncTest.collectMetadata;
import static io.mateu.core.application.LayoutSyncTest.page;
import static org.assertj.core.api.Assertions.assertThat;

import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.FormFieldDto;
import io.mateu.dtos.ResponsiveGridDto;
import io.mateu.uidl.annotations.Label;
import io.mateu.uidl.annotations.ReadOnly;
import io.mateu.uidl.annotations.Section;
import io.mateu.uidl.annotations.Tab;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.annotations.Zone;
import io.mateu.uidl.annotations.Zones;
import java.util.List;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

/**
 * A back-office record page (the "record page spacing" report, 2026-12): zoned columns of property
 * lists keep a real gutter, and a grid that opens a section or a tab named like it does not repeat
 * that title as its own label.
 */
class RecordPageSpacingSyncTest {

  public record Line(String description, String status) {}

  @SuppressWarnings("unused")
  @UI("/record-spacing/zones")
  @ReadOnly
  @Zones({@Zone(name = "a", width = "60%"), @Zone(name = "b", width = "40%")})
  public static class ZonedRecord {
    @Section(value = "Booking", zone = "a", propertyList = true)
    String audit = "IKABRTOVA (06/12/2026 18:48:12), IKABRTOVA (06/12/2026 18:48:12)";

    @Section(value = "Sale", zone = "b", propertyList = true)
    String net = "147.00";
  }

  @SuppressWarnings("unused")
  @UI("/record-spacing/sections")
  @ReadOnly
  public static class SectionedRecord {
    @Section("Header")
    String locator = "1411569";

    @Section("Services")
    List<Line> services = List.of(new Line("Hotel", "OK"));

    @Section("Notes")
    String note = "n";

    @Section("Notes")
    List<Line> notes = List.of(new Line("Late arrival", "OK"));

    @Section("Other")
    @Label("Lines")
    List<Line> other = List.of(new Line("x", "OK"));

    @Section("Tabs")
    @Tab("Passengers")
    List<Line> passengers = List.of(new Line("Ana", "OK"));

    @Section("Tabs")
    @Tab("Rooms")
    List<Line> lines = List.of(new Line("DBL", "OK"));
  }

  static TestMateu mateu;

  @BeforeAll
  static void boot() {
    mateu = TestMateu.withUis(ZonedRecord.class, SectionedRecord.class);
  }

  @AfterAll
  static void shutdown() {
    mateu.close();
  }

  private static String labelOf(String fieldId) {
    return collectMetadata(page(mateu.sync("/record-spacing/sections")), FormFieldDto.class)
        .stream()
        .filter(f -> fieldId.equals(f.fieldId()))
        .findFirst()
        .orElseThrow()
        .label();
  }

  @Test
  void zonedColumnsKeepAGutter() {
    var grids = collectMetadata(page(mateu.sync("/record-spacing/zones")), ResponsiveGridDto.class);
    assertThat(grids).isNotEmpty();
    assertThat(grids.get(0).gap()).isEqualTo("2rem");
  }

  @Test
  void aGridOpeningASectionNamedLikeItDropsItsLabel() {
    assertThat(labelOf("services")).isEmpty();
  }

  @Test
  void aGridNamedLikeTheTabItOpensDropsItsLabel() {
    assertThat(labelOf("passengers")).isEmpty();
  }

  @Test
  void aGridAfterOtherFieldsKeepsItsLabel() {
    assertThat(labelOf("notes")).isEqualTo("Notes");
  }

  @Test
  void aGridNamedOtherwiseKeepsItsLabel() {
    assertThat(labelOf("other")).isEqualTo("Lines");
    assertThat(labelOf("lines")).isEqualTo("Lines");
  }
}
