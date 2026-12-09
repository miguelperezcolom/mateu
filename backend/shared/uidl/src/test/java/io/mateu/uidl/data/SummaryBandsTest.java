package io.mateu.uidl.data;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

import io.mateu.uidl.annotations.Aggregate;
import io.mateu.uidl.annotations.Label;
import io.mateu.uidl.annotations.Stereotype;
import io.mateu.uidl.annotations.Summary;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.math.BigDecimal;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

/** The summary band built from a row class: lines, values, labels and how each value reads. */
class SummaryBandsTest {

  @Summary(by = "currency")
  static class Booking {
    String currency;

    @Aggregate(AggregateFunction.sum)
    @Stereotype(FieldStereotype.money)
    @Label("Total")
    BigDecimal amount;

    @Aggregate(AggregateFunction.count)
    String id;

    @Aggregate(AggregateFunction.max)
    int nights;

    @Aggregate(AggregateFunction.avg)
    long guests;

    @Aggregate(AggregateFunction.min)
    double rate;

    Booking(String currency, String amount, String id, int nights, long guests, double rate) {
      this.currency = currency;
      this.amount = amount != null ? new BigDecimal(amount) : null;
      this.id = id;
      this.nights = nights;
      this.guests = guests;
      this.rate = rate;
    }

    public String getCurrency() {
      return currency;
    }
  }

  @Retention(RetentionPolicy.RUNTIME)
  @Summary
  @interface Totals {}

  @Totals
  record Line(@Aggregate(AggregateFunction.sum) Integer qty) {}

  record Plain(String name) {}

  @Test
  void theSummaryIsReadDirectlyOrThroughAComposedAnnotation() {
    assertEquals("currency", SummaryBands.declaredOn(Booking.class).by());
    assertEquals("", SummaryBands.declaredOn(Line.class).by());
    assertNull(SummaryBands.declaredOn(Plain.class));
    assertNull(SummaryBands.declaredOn(null));
  }

  @Test
  void oneLinePerValueOrderedCaseInsensitivelyWithEveryAggregate() {
    var band =
        SummaryBands.fromRows(
            Booking.class,
            "currency",
            List.of(
                new Booking("usd", "10", "1", 2, 1, 80.0),
                new Booking("EUR", "100", "2", 3, 2, 90.0),
                new Booking("EUR", "50", null, 5, 4, 70.0)));
    assertEquals(2, band.lines().size());
    var eur = band.lines().get(0);
    assertEquals("EUR", eur.label());
    assertEquals(
        List.of("Total", "Id", "Nights", "Guests", "Rate"),
        eur.values().stream().map(SummaryValue::label).toList());
    assertEquals(
        List.of("money", "integer", "integer", "number", "number"),
        eur.values().stream().map(SummaryValue::dataType).toList());
    assertEquals(150.0, eur.values().get(0).value());
    assertEquals(1L, eur.values().get(1).value());
    assertEquals(5.0, eur.values().get(2).value());
    assertEquals(3.0, eur.values().get(3).value());
    assertEquals(70.0, eur.values().get(4).value());
    assertEquals("usd", band.lines().get(1).label());
  }

  @Test
  void withoutByThereIsOneLineOfTotalsAndMapsAreReadAsRows() {
    var band = SummaryBands.fromRows(Line.class, "", List.of(new Line(2), new Line(3)));
    assertEquals(1, band.lines().size());
    assertNull(band.lines().get(0).label());
    assertEquals(5.0, band.lines().get(0).values().get(0).value());
    assertEquals("integer", band.lines().get(0).values().get(0).dataType());

    var fromMaps =
        SummaryBands.fromRows(Line.class, null, List.of(Map.of("qty", 4), Map.of("other", 1)));
    assertEquals(4.0, fromMaps.lines().get(0).values().get(0).value());
  }

  @Test
  void aColumnWithNoNumbersHasNoValueAndAMissingSummaryNoValues() {
    var band = SummaryBands.fromRows(Line.class, null, List.of(Map.of("qty", "n/a")));
    assertNull(band.lines().get(0).values().get(0).value());
    var empty = SummaryBands.fromSummaries(Line.class, null, new ListingSummaries(null, List.of()));
    assertNull(empty.lines().get(0).values().get(0).value());
  }

  @Test
  void labelsAndDataTypesWhenTheFieldIsUnknown() {
    assertEquals("Total amount", SummaryBands.labelOf(null, "totalAmount"));
    assertEquals("number", SummaryBands.dataTypeOf(null, AggregateFunction.sum));
    assertEquals("integer", SummaryBands.dataTypeOf(null, AggregateFunction.count));
  }
}
