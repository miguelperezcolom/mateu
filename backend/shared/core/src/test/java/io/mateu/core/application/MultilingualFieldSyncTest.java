package io.mateu.core.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import io.mateu.core.infra.multilingual.MultilingualText;
import io.mateu.core.testutil.TestMateu;
import io.mateu.core.testutil.WireWalk;
import io.mateu.dtos.FormFieldDto;
import io.mateu.dtos.PairDto;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.dtos.UIIncrementDto;
import io.mateu.uidl.annotations.Multilingual;
import io.mateu.uidl.annotations.ReadOnly;
import io.mateu.uidl.annotations.Toolbar;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.FieldStereotype;
import io.mateu.uidl.data.ListingData;
import io.mateu.uidl.data.Message;
import io.mateu.uidl.data.SearchRequest;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.Listing;
import io.mateu.uidl.interfaces.TextTranslator;
import jakarta.validation.constraints.NotEmpty;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;

/** {@code @Multilingual}: one field holding a text per language, with optional translation. */
class MultilingualFieldSyncTest {

  @UI("/multilingual")
  public static class MultilingualForm {
    @Multilingual(
        languages = {"es", "en", "de"},
        multiline = true)
    @NotEmpty
    Map<String, String> description = new LinkedHashMap<>();

    @Multilingual Map<String, String> slogan = new LinkedHashMap<>();

    @Multilingual(
        languages = {"es", "en"},
        translatable = false,
        autoTranslate = false)
    Map<String, String> legalName = new LinkedHashMap<>();

    @Multilingual(languages = {"es", "en"})
    @ReadOnly
    Map<String, String> fixed = new LinkedHashMap<>(Map.of("es", "Hola"));

    @Toolbar
    public Message save() {
      return new Message("saved " + description.get("es"));
    }
  }

  /** Puts the language in front of the text, and refuses German. */
  static class FakeTranslator implements TextTranslator {
    @Override
    public Map<String, String> translate(
        String text, String from, List<String> to, HttpRequest httpRequest) {
      var answer = new LinkedHashMap<String, String>();
      for (var language : to) {
        if (!"de".equals(language)) {
          answer.put(language, language + ":" + text);
        }
      }
      // what nobody asked for never reaches the field
      answer.put("fr", "fr:" + text);
      return answer;
    }
  }

  public record Product(String code, @Multilingual Map<String, String> name) {}

  @UI("/multilingual-products")
  public static class Products implements Listing<Product> {
    @Override
    public ListingData<Product> search(SearchRequest request, HttpRequest httpRequest) {
      return ListingData.from(
          List.of(
              new Product("p1", Map.of("es", "Mesa", "en", "Table")),
              new Product("p2", Map.of("de", "Stuhl"))));
    }
  }

  @AfterEach
  void clearSetting() {
    System.clearProperty("mateu.languages");
    System.clearProperty("mateu.locale");
  }

  private static Map<String, FormFieldDto> fields(TestMateu mateu) {
    var increment =
        mateu.run(RunActionRqDto.builder().route("/multilingual").actionId("").build(), Map.of());
    return WireWalk.all(increment, FormFieldDto.class).stream()
        .collect(Collectors.toMap(FormFieldDto::fieldId, f -> f, (a, b) -> a));
  }

  private static Map<String, String> attributes(FormFieldDto field) {
    return field.attributes() == null
        ? Map.of()
        : field.attributes().stream()
            .collect(Collectors.toMap(PairDto::key, p -> String.valueOf(p.value())));
  }

  private static UIIncrementDto translate(
      TestMateu mateu, String field, String text, String from, Object targets) {
    var parameters = new LinkedHashMap<String, Object>();
    parameters.put("_text", text);
    parameters.put("_from", from);
    if (targets != null) {
      parameters.put("_targets", targets);
    }
    return mateu.run(
        RunActionRqDto.builder()
            .route("/multilingual")
            .consumedRoute("")
            .actionId("translate-" + field)
            .serverSideType(MultilingualForm.class.getName())
            .componentState(Map.of())
            .parameters(parameters)
            .build());
  }

  @Test
  void theFieldCarriesItsLanguagesAndHowItIsDrawn() {
    System.setProperty("mateu.languages", "ca, es ,ca");
    try (var mateu = TestMateu.withUis(MultilingualForm.class)) {
      var fields = fields(mateu);
      var description = fields.get("description");
      assertThat(description.stereotype()).isEqualTo(FieldStereotype.multilingual.name());
      assertThat(attributes(description))
          .containsEntry("languages", "es,en,de")
          .containsEntry("multiline", "true")
          // no translator registered: no Translate action
          .doesNotContainKey("translateActionId");
      // undeclared languages: the application's setting, trimmed and without repeats
      assertThat(attributes(fields.get("slogan"))).containsEntry("languages", "ca,es");
      assertThat(attributes(fields.get("legalName"))).containsEntry("translatable", "false");
    }
  }

  @Test
  void withoutAnyConfigurationTheFieldIsEnglishOnly() {
    try (var mateu = TestMateu.withUis(MultilingualForm.class)) {
      assertThat(attributes(fields(mateu).get("slogan"))).containsEntry("languages", "en");
    }
  }

  @Test
  void withATranslatorAnEditableFieldOffersTranslation() {
    try (var mateu =
        TestMateu.withUisAndBeans(List.of(new FakeTranslator()), MultilingualForm.class)) {
      var fields = fields(mateu);
      assertThat(attributes(fields.get("description")))
          .containsEntry("translateActionId", "translate-description");
      // translatable = false, read-only, or a single language: no translation
      assertThat(attributes(fields.get("legalName"))).doesNotContainKey("translateActionId");
      assertThat(attributes(fields.get("fixed"))).doesNotContainKey("translateActionId");
      assertThat(attributes(fields.get("slogan"))).doesNotContainKey("translateActionId");
      assertThat(String.valueOf(mateu.sync("/multilingual")))
          .contains("ActionDto[id=translate-description");
    }
  }

  @Test
  void translatingAnswersOnlyTheTranslationsOfTheFieldsLanguages() {
    try (var mateu =
        TestMateu.withUisAndBeans(List.of(new FakeTranslator()), MultilingualForm.class)) {
      var wire = String.valueOf(translate(mateu, "description", "Hola", "es", List.of("en", "de")));
      // en translated; de left out by the translator; fr never asked for
      assertThat(wire).contains("_translations={en=en:Hola}").doesNotContain("fr:Hola");
      // no targets = every other language of the field
      assertThat(String.valueOf(translate(mateu, "description", "Hola", "es", null)))
          .contains("_translations={en=en:Hola}");
      // a comma list works too, and a language the field does not have is dropped
      assertThat(String.valueOf(translate(mateu, "description", "Hi", "en", "es, it")))
          .contains("_translations={es=es:Hi}");
    }
  }

  @Test
  void translationIsRefusedWhereTheFieldDoesNotOfferIt() {
    try (var mateu =
        TestMateu.withUisAndBeans(List.of(new FakeTranslator()), MultilingualForm.class)) {
      assertThatThrownBy(() -> translate(mateu, "legalName", "Hola", "es", null))
          .hasMessageContaining("legalName");
      // a caller mistake is told, as written
      assertThat(translate(mateu, "description", "Hola", "it", null).messages().get(0).text())
          .contains("Unknown language: it");
    }
    try (var mateu = TestMateu.withUis(MultilingualForm.class)) {
      assertThatThrownBy(() -> translate(mateu, "description", "Hola", "es", null))
          .hasMessageContaining("translate-description");
    }
  }

  @Test
  void requiredMeansATextInTheMainLanguage() {
    try (var mateu = TestMateu.withUis(MultilingualForm.class)) {
      assertThat(String.valueOf(mateu.sync("/multilingual")))
          .contains("state['description'] != null && state['description']['es'] != null");
      var onlyEnglish =
          mateu.run(
              RunActionRqDto.builder()
                  .route("/multilingual")
                  .consumedRoute("")
                  .actionId("save")
                  .serverSideType(MultilingualForm.class.getName())
                  .componentState(Map.of("description", Map.of("en", "Hello", "es", " ")))
                  .build());
      assertThat(String.valueOf(onlyEnglish)).doesNotContain("saved");
      var spanish =
          mateu.run(
              RunActionRqDto.builder()
                  .route("/multilingual")
                  .consumedRoute("")
                  .actionId("save")
                  .serverSideType(MultilingualForm.class.getName())
                  .componentState(Map.of("description", Map.of("es", "Hola")))
                  .build());
      assertThat(spanish.messages().get(0).text()).isEqualTo("saved Hola");
    }
  }

  @Test
  void aListingCellShowsOneText() {
    System.setProperty("mateu.locale", "en");
    try (var mateu = TestMateu.withUis(Products.class)) {
      var rows =
          String.valueOf(
              mateu.run(
                  RunActionRqDto.builder()
                      .route("/multilingual-products")
                      .consumedRoute("")
                      .actionId("search")
                      .serverSideType(Products.class.getName())
                      .componentState(Map.of())
                      .parameters(Map.of("page", 0, "size", 10))
                      .build()));
      // English UI: the English text, else the first one written
      assertThat(rows).contains("name=Table").contains("name=Stuhl").doesNotContain("en=Table");
    }
  }

  @Test
  void thePreferredTextFollowsTheLanguageThenTheFirstWritten() {
    var texts = new LinkedHashMap<String, String>();
    texts.put("es", "");
    texts.put("pt-BR", "Mesa");
    texts.put("en", "Table");
    assertThat(MultilingualText.preferred(texts, "en-GB")).isEqualTo("Table");
    assertThat(MultilingualText.preferred(texts, "pt")).isEqualTo("Mesa");
    assertThat(MultilingualText.preferred(texts, "es")).isEqualTo("Mesa");
    assertThat(MultilingualText.preferred(texts, null)).isEqualTo("Mesa");
    assertThat(MultilingualText.preferred(Map.of(), "en")).isEmpty();
  }
}
