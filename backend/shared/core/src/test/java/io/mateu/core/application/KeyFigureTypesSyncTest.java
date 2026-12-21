package io.mateu.core.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.tuple;

import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.KPIDto;
import io.mateu.dtos.PageDto;
import io.mateu.uidl.annotations.KPI;
import io.mateu.uidl.annotations.Stereotype;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.Amount;
import io.mateu.uidl.data.FieldStereotype;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.util.List;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

/**
 * A {@code @KPI} says what its value is, so the client writes a date and an amount of money in the
 * UI's locale. They used to travel as {@code toString()}: "2027-05-03" in the header beside
 * "5/3/2027" in the list below, and an amount in the JVM's locale.
 */
class KeyFigureTypesSyncTest {

  @UI("/key-figure-types")
  public static class Stay {
    @KPI public LocalDate arrival = LocalDate.of(2027, 5, 3);
    @KPI public LocalDateTime changed = LocalDateTime.of(2027, 1, 2, 10, 15);
    @KPI public Instant sent = Instant.parse("2027-01-02T10:15:30Z");
    @KPI public LocalTime transfer = LocalTime.of(9, 30);
    @KPI public Amount balance = new Amount("EUR", 1552);
    @KPI public Amount deposit = new Amount("GBP", 40.5, "en-GB");
    @KPI public Amount credit;

    @KPI
    @Stereotype(FieldStereotype.money)
    public BigDecimal tax = new BigDecimal("1E+3");

    @KPI public BigDecimal weight = new BigDecimal("12.5");
    @KPI public int nights = 7;
    @KPI public String agency = "Acme";
    public String guest = "Ada";
  }

  static TestMateu mateu;

  @BeforeAll
  static void boot() {
    mateu = TestMateu.withUis(Stay.class);
  }

  @AfterAll
  static void shutdown() {
    mateu.close();
  }

  @Test
  void aKeyFigureTravelsAsAPlainValueWithItsType() {
    assertThat(figures())
        .extracting(KPIDto::title, KPIDto::text, KPIDto::dataType, KPIDto::locale)
        .containsExactly(
            tuple("Arrival", "2027-05-03", "date", null),
            tuple("Changed", "2027-01-02T10:15", "dateTime", null),
            tuple("Sent", "2027-01-02T10:15:30Z", "dateTime", null),
            tuple("Transfer", "09:30", "time", null),
            tuple("Balance", "1552.0 EUR", "money", null),
            tuple("Deposit", "40.5 GBP", "money", "en-GB"),
            tuple("Credit", "", "money", null),
            tuple("Tax", "1000", "money", null),
            tuple("Weight", "12.5", null, null),
            tuple("Nights", "7", null, null),
            tuple("Agency", "Acme", null, null));
  }

  @Test
  void theRecordOfACrudReadsItsFiguresFromTheStateWithTheirType() {
    assertThat(io.mateu.core.infra.declarative.FormViewModel.createKpis(new Stay()))
        .extracting(
            kpi -> kpi.title(), kpi -> kpi.text(), kpi -> kpi.dataType(), kpi -> kpi.locale())
        .contains(
            tuple("Arrival", "${state.arrival}", io.mateu.uidl.data.FieldDataType.date, null),
            tuple(
                "Deposit",
                "${state.deposit.value} ${state.deposit.currency}",
                io.mateu.uidl.data.FieldDataType.money,
                "${state.deposit.locale}"),
            tuple("Nights", "${state.nights}", null, null));
  }

  @Test
  void anAmountHasNoLocaleOfItsOwnUnlessItIsGiven() {
    assertThat(new Amount("EUR", 1).locale()).isNull();
    assertThat(new Amount("EUR", 1140, "de-DE").toString()).startsWith("1.140,00").endsWith("€");
  }

  private static List<KPIDto> figures() {
    var page =
        io.mateu.core.testutil.WireWalk.first(mateu.sync("/key-figure-types"), PageDto.class);
    assertThat(page).isNotNull();
    return page.kpis();
  }
}
