package io.mateu.core.application;

import static io.mateu.core.application.ImportWizardSyncTest.wire;
import static org.assertj.core.api.Assertions.assertThat;

import io.mateu.core.infra.declarative.orchestrators.importwizard.ImportWizard;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.dtos.UIIncrementDto;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.interfaces.HttpRequest;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import java.math.BigDecimal;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;

/**
 * The files people really have, through the whole import wizard: what reaches {@code importRows} is
 * what the file says, and what can't be read as it is written is said, not guessed.
 */
class ImportWizardFilesSyncTest {

  public static class Person {
    public String name;
    public String alias;

    @Min(0)
    @Max(10)
    public BigDecimal amount;

    @Min(0)
    @Max(10)
    public Double rate;

    public Boolean active;
    public boolean member;

    @Override
    public String toString() {
      return name + "/" + alias + "/" + amount;
    }
  }

  static List<Person> imported;

  @UI("/people-import")
  public static class PeopleImport extends ImportWizard<Person> {
    @Override
    protected void importRows(List<Person> rows, HttpRequest httpRequest) {
      imported = List.copyOf(rows);
    }
  }

  static TestMateu mateu;

  @BeforeAll
  static void boot() {
    mateu = TestMateu.withUis(PeopleImport.class);
  }

  @AfterAll
  static void shutdown() {
    mateu.close();
  }

  @BeforeEach
  void reset() {
    imported = null;
  }

  // ── which column goes to which field ────────────────────────────────────────

  @Test
  void aColumnNamedLikeAFieldKeepsItFromOneThatOnlyLooksLikeIt() throws Exception {
    for (var csv : List.of("name,surname\nAna,Luna\n", "surname,name\nLuna,Ana\n")) {
      var mapping = mapping(csv);
      assertThat(targets(mapping)).as(csv).containsExactlyInAnyOrder("name", "");
      doImport(checked(mapping));
      assertThat(imported).extracting(person -> person.name).containsExactly("Ana");
    }
  }

  @Test
  void twoColumnsThatLookLikeTheSameFieldAreLeftToTheUser() throws Exception {
    assertThat(targets(mapping("first name,last name,Amount (EUR)\nAna,Luna,5\n")))
        .containsExactly("", "", "amount");
  }

  @Test
  void twoColumnsForOneFieldAreRefusedUntilTheUserChooses() throws Exception {
    var mapping = mapping("name,nick\nAna,Luna\n");
    rows(mapping).get(1).put("targetField", "name");
    var refused = run("next", mapping);
    assertThat(refused.fragments()).isEmpty();
    assertThat(String.valueOf(refused.messages())).contains("name", "nick");
    // back at the file, it can go on: its columns are matched again
    assertThat(targets(state(run("next", state(run("back", mapping))))))
        .containsExactly("name", "");

    rows(mapping).get(1).put("targetField", "alias");
    doImport(checked(mapping));
    assertThat(imported).extracting(Person::toString).containsExactly("Ana/Luna/null");
  }

  // ── two columns with the same header ────────────────────────────────────────

  @Test
  void twoColumnsWithTheSameHeaderKeepTheirOwnValues() throws Exception {
    var mapping = mapping("name,name\nAna,Anita\nLuis,Lucho\n");
    assertThat(rows(mapping)).extracting(row -> row.get("sample")).containsExactly("Ana", "Anita");
    assertThat(targets(mapping)).containsExactly("name", "");
    rows(mapping).get(1).put("targetField", "alias");
    var checked = checked(mapping);
    assertThat(checked).containsEntry("columnsLeftOut", 0);
    doImport(checked);
    assertThat(imported)
        .extracting(Person::toString)
        .containsExactly("Ana/Anita/null", "Luis/Lucho/null");
  }

  @Test
  void theSecondOfTwoEqualHeadersCanBeTheOnlyOneImported() throws Exception {
    var mapping = mapping("name,name\nAna,Anita\n");
    rows(mapping).get(0).put("targetField", "");
    rows(mapping).get(1).put("targetField", "name");
    var checked = checked(mapping);
    assertThat(checked).containsEntry("columnsLeftOut", 1);
    doImport(checked);
    assertThat(imported).extracting(person -> person.name).containsExactly("Anita");
  }

  // ── limits ──────────────────────────────────────────────────────────────────

  @ParameterizedTest
  @CsvSource({
    "0,true",
    "0.00,true",
    "0.01,true",
    "9.99,true",
    "10,true",
    "10.00,true",
    "10.01,false",
    "-0.01,false",
    "11,false",
    "-1,false",
    "99999999999999999999,false"
  })
  void aDecimalIsHeldToTheLimitsWithItsDecimals(String said, boolean valid) throws Exception {
    for (var column : List.of("amount", "rate")) {
      var checked = checked(mapping("name," + column + "\nA," + said + "\n"));
      assertThat(checked).as(column).containsEntry("validRows", valid ? 1 : 0);
      doImport(checked);
      assertThat(imported).hasSize(valid ? 1 : 0);
    }
  }

  // ── yes and no ──────────────────────────────────────────────────────────────

  @ParameterizedTest
  @CsvSource({
    "true,true",
    "TRUE,true",
    "yes,true",
    "Y,true",
    "1,true",
    "on,true",
    "sí,true",
    "VERDADERO,true",
    "vrai,true",
    "Wahr,true",
    "false,false",
    "False,false",
    "no,false",
    "n,false",
    "0,false",
    "off,false",
    "FALSO,false",
    "faux,false",
    "falsch,false",
    "não,false"
  })
  void aYesOrANoIsReadInTheWaysASpreadsheetWritesIt(String said, boolean is) throws Exception {
    doImport(checked(mapping("name,active,member\nA," + said + "," + said + "\n")));
    assertThat(imported).hasSize(1);
    assertThat(imported.getFirst().active).isEqualTo(is);
    assertThat(imported.getFirst().member).isEqualTo(is);
  }

  @ParameterizedTest
  @ValueSource(strings = {"tru", "2", "maybe", "x", "yes!"})
  void aWordThatIsNeitherIsSaidOnItsLineAndColumn(String said) throws Exception {
    var checked = checked(mapping("name,active,member\nA,," + said + "\nB," + said + ",\nC,,\n"));
    assertThat(checked).containsEntry("validRows", 1).containsEntry("invalidRows", 2);
    assertThat(issues(checked))
        .containsExactly(
            "2|member|" + said + "|Cannot convert to boolean",
            "3|active|" + said + "|Cannot convert to Boolean");
    doImport(checked);
    assertThat(imported).extracting(person -> person.name).containsExactly("C");
    assertThat(imported.getFirst().active).isNull();
  }

  // ── files that are not well written ─────────────────────────────────────────

  @Test
  void aRowWithMoreValuesThanColumnsIsNotImportedInPart() throws Exception {
    var checked = checked(mapping("name,amount\nA,1\nB,9,25\nC,2\n"));
    assertThat(checked).containsEntry("validRows", 2).containsEntry("invalidRows", 1);
    assertThat(issues(checked))
        .containsExactly("3||25|More values than columns: check the separators and the quotes");
    doImport(checked);
    assertThat(imported).extracting(person -> person.name).containsExactly("A", "C");
  }

  @Test
  void whatASpreadsheetWritesForEmptyCellsIsNoError() throws Exception {
    // short rows, spare separators at the end, a file with a byte order mark
    doImport(checked(mapping("\uFEFFname,alias,amount\r\nA\r\nB,b\r\nC,c,3,,\r\nD,,4, \r\n")));
    assertThat(imported)
        .extracting(Person::toString)
        .containsExactly("A/null/null", "B/b/null", "C/c/3", "D/null/4");
  }

  @Test
  void aQuoteThatIsNeverClosedStopsTheImportSayingItsLine() throws Exception {
    for (var csv : List.of("name,alias\nA,a\n\nB,\"uno\nC,dos\n", "name,alias\nA,a\n\nB,\"\n")) {
      var state = state(mateu.sync("/people-import"));
      state.put("pasted", csv);
      var refused = run("next", state);
      assertThat(refused.fragments()).isEmpty();
      assertThat(String.valueOf(refused.messages())).contains("line 4");
    }
  }

  @Test
  void aQuoteInsideAValueIsPartOfIt() throws Exception {
    doImport(checked(mapping("name,alias\nTV,24\"\nPhone,6\"\nCable, \"a, b\"\n")));
    assertThat(imported)
        .extracting(Person::toString)
        .containsExactly("TV/24\"/null", "Phone/6\"/null", "Cable/a, b/null");
  }

  @Test
  void aProblemIsSaidWithTheLineOfTheFile() throws Exception {
    var checked =
        checked(mapping("name,amount\r\nA,1\r\n\r\n\"B\nb\",XX\r\n,\r\nC,YY\r\n\n\nD,1,2,3\r\n"));
    assertThat(checked).containsEntry("validRows", 1);
    assertThat(issues(checked))
        .extracting(issue -> issue.split("\\|")[0])
        .containsExactly("4", "7", "10");
  }

  // ── helpers ─────────────────────────────────────────────────────────────────

  private static Map<String, Object> mapping(String csv) throws Exception {
    var state = state(mateu.sync("/people-import"));
    state.put("pasted", csv);
    return state(run("next", state));
  }

  private static Map<String, Object> checked(Map<String, Object> mapping) throws Exception {
    var checked = state(run("next", mapping));
    assertThat(checked).containsEntry("position", 2);
    return checked;
  }

  private static void doImport(Map<String, Object> checked) throws Exception {
    imported = null;
    run("doImport", checked);
    assertThat(imported).isNotNull();
  }

  private static UIIncrementDto run(String actionId, Map<String, Object> state) throws Exception {
    return mateu.run(
        RunActionRqDto.builder()
            .route("/people-import")
            .actionId(actionId)
            .serverSideType(PeopleImport.class.getName())
            .componentState(wire(state))
            .build());
  }

  @SuppressWarnings("unchecked")
  private static Map<String, Object> state(UIIncrementDto increment) throws Exception {
    assertThat(increment.fragments()).as("" + increment.messages()).isNotEmpty();
    var state = wire((Map<String, Object>) increment.fragments().getFirst().state());
    return new com.fasterxml.jackson.databind.ObjectMapper().convertValue(state, Map.class);
  }

  @SuppressWarnings("unchecked")
  private static List<Map<String, Object>> rows(Map<String, Object> mapping) {
    return (List<Map<String, Object>>) mapping.get("mappings");
  }

  private static List<Object> targets(Map<String, Object> mapping) {
    return rows(mapping).stream().map(row -> row.get("targetField")).toList();
  }

  @SuppressWarnings("unchecked")
  private static List<String> issues(Map<String, Object> checked) {
    return ((List<Map<String, Object>>) checked.get("issues"))
        .stream()
            .map(
                issue ->
                    issue.get("line")
                        + "|"
                        + issue.get("column")
                        + "|"
                        + issue.get("value")
                        + "|"
                        + issue.get("problem"))
            .toList();
  }
}
