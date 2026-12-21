package io.mateu.core.domain.out.componentmapper;

import static org.assertj.core.api.Assertions.assertThat;

import io.mateu.uidl.annotations.Button;
import io.mateu.uidl.annotations.DetailFormCustomisation;
import io.mateu.uidl.annotations.Hidden;
import io.mateu.uidl.annotations.HiddenInList;
import io.mateu.uidl.annotations.InlineEditing;
import io.mateu.uidl.annotations.Lookup;
import io.mateu.uidl.annotations.MasterDetail;
import io.mateu.uidl.annotations.Multiline;
import io.mateu.uidl.annotations.OnRowSelected;
import io.mateu.uidl.annotations.ReadOnly;
import io.mateu.uidl.annotations.Stereotype;
import io.mateu.uidl.data.FieldStereotype;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

/** Where the rows of a grid field are edited: in their cells or in a form of their own. */
class RowEditingTest {

  enum Vat {
    GENERAL,
    REDUCED
  }

  record Five(
      String concept,
      int quantity,
      @Stereotype(FieldStereotype.money) BigDecimal unitPrice,
      Vat vat,
      LocalDate day) {}

  record FiveAndMore(
      @Hidden String id,
      String concept,
      int quantity,
      BigDecimal unitPrice,
      Vat vat,
      boolean free,
      @ReadOnly BigDecimal amount) {}

  record Six(String a, String b, String c, String d, String e, String f) {}

  record WithNotes(String concept, @Multiline String notes) {}

  record WithLookup(String concept, @Lookup String supplierId) {}

  record WithDateTime(String concept, LocalDateTime at) {}

  record WithObject(String concept, Five five) {}

  record WithList(String concept, List<String> tags) {}

  record NotAllShown(String concept, @HiddenInList String internal) {}

  record Conditional(boolean free, @Hidden("state.free") BigDecimal price) {}

  record NothingToFillIn(@ReadOnly String concept) {}

  static class WithButton {
    String concept;

    @Button
    void calculate() {}
  }

  static class Host {
    List<Five> five;
    List<FiveAndMore> fiveAndMore;
    List<Six> six;
    List<WithNotes> notes;
    List<WithLookup> lookup;
    List<WithDateTime> dateTime;
    List<WithObject> object;
    List<WithList> list;
    List<NotAllShown> notAllShown;
    List<Conditional> conditional;
    List<NothingToFillIn> nothing;
    List<WithButton> button;
    List<String> texts;
    @InlineEditing List<Six> declaredInRow;
    @DetailFormCustomisation List<Five> declaredForm;

    @MasterDetail(minHeightWhenDetailVisible = "20rem")
    List<Five> declaredMasterDetail;

    @OnRowSelected("open")
    List<Five> rowDoesSomethingElse;
  }

  private static boolean inPlace(String field) throws Exception {
    return RowEditing.inPlace(Host.class.getDeclaredField(field));
  }

  @Test
  void aSmallRowOfPlainFieldsIsEditedInPlace() throws Exception {
    assertThat(inPlace("five")).isTrue();
    // neither a hidden field nor a read-only one is a cell to fill in
    assertThat(inPlace("fiveAndMore")).isTrue();
  }

  @Test
  void aRowThatDoesNotFitItsCellsKeepsItsForm() throws Exception {
    for (var field :
        List.of(
            "six",
            "notes",
            "lookup",
            "dateTime",
            "object",
            "list",
            "notAllShown",
            "conditional",
            "nothing",
            "button",
            "texts")) {
      assertThat(inPlace(field)).as(field).isFalse();
    }
  }

  @Test
  void whatTheAppDeclaresWins() throws Exception {
    assertThat(inPlace("declaredInRow")).isTrue();
    assertThat(inPlace("declaredForm")).isFalse();
    assertThat(inPlace("declaredMasterDetail")).isFalse();
    assertThat(inPlace("rowDoesSomethingElse")).isFalse();
  }

  @Test
  void onlyARowTheUserAddedAndLeftEmptyIsDropped() {
    var added = row("5b1c-uuid", null, 0);
    var filled = row("77aa-uuid", "Minibar", 0);
    added.put("_initial", Map.of());
    filled.put("_initial", Map.of());
    var storedEmpty = row(0, null, 0);
    var data = new HashMap<String, Object>();
    data.put("five", new ArrayList<>(List.of(storedEmpty, added, filled)));
    data.put("six", new ArrayList<>(List.of(added)));

    var kept = RowEditing.withoutBlankRows(Host.class, data);

    assertThat((List<Object>) kept.get("five")).containsExactly(storedEmpty, filled);
    // a grid whose rows have their own form: an empty row was sent on purpose
    assertThat((List<Object>) kept.get("six")).containsExactly(added);
  }

  @Test
  void aRowStillWithTheDefaultsItCameWithIsEmpty() {
    var fresh = new HashMap<String, Object>(Map.of("vat", "GENERAL", "quantity", 1));
    fresh.put("concept", null);
    var added = RowEditing.newRow(fresh);

    assertThat(added.get("_rowNumber")).isInstanceOf(String.class);
    assertThat(RowEditing.isBlankRow(added)).isTrue();
    added.put("vat", "REDUCED");
    assertThat(RowEditing.isBlankRow(added)).isFalse();
  }

  private static Map<String, Object> row(Object number, String concept, int quantity) {
    var row = new HashMap<String, Object>();
    row.put("_rowNumber", number);
    row.put("concept", concept);
    row.put("quantity", quantity);
    return row;
  }
}
