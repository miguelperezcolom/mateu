package io.mateu.openapi;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.mateu.core.application.authoring.AuthoringResources;
import io.mateu.core.application.authoring.UidlValidator;
import io.mateu.core.application.runaction.YamlUidlLoader;
import io.mateu.core.infra.TemplateInterpolator;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.stream.Stream;
import org.junit.jupiter.api.DynamicTest;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestFactory;
import org.junit.jupiter.api.io.TempDir;

class OpenApiUiTest {

  private static final ObjectMapper OM = new ObjectMapper();
  private static final UidlValidator VALIDATOR =
      new UidlValidator(AuthoringResources.specsSchema(OM), OM);
  private static final YamlUidlLoader LOADER = new YamlUidlLoader();

  private static String resource(String name) throws Exception {
    return Files.readString(Path.of("src/test/resources/openapi", name));
  }

  private static OpenApiUi.Result swapi() throws Exception {
    return OpenApiUi.generate(resource("swapi.json"), resource("swapi-overrides.yaml"));
  }

  private static OpenApiUi.Result clinic(String overrides) throws Exception {
    return OpenApiUi.generate(resource("clinic.yaml"), overrides);
  }

  private static JsonNode tree(OpenApiUi.Result result, String file) throws Exception {
    return OpenApiSpec.YAML.readTree(result.files().get(file));
  }

  private static JsonNode source(OpenApiUi.Result result, String name) throws Exception {
    for (var s : tree(result, "sources.yaml").get("sources")) {
      if (s.get("name").asText().equals(name)) return s;
    }
    throw new AssertionError("no source " + name);
  }

  // ── what is written is Mateu YAML
  // ───────────────────────────────────────────────────────────────

  @TestFactory
  Stream<DynamicTest> everyGeneratedPageIsValidAndLoads() throws Exception {
    var tests = new ArrayList<DynamicTest>();
    for (var entry : List.of(Map.entry("swapi", swapi()), Map.entry("clinic", clinic(null)))) {
      for (var file : entry.getValue().files().entrySet()) {
        tests.add(
            DynamicTest.dynamicTest(
                entry.getKey() + "/" + file.getKey(),
                () -> {
                  var yaml = file.getValue();
                  assertThat(yaml).startsWith(OpenApiUi.HEADER);
                  var report = VALIDATOR.validate(yaml, null);
                  assertThat(report.get("errors")).as(report.toPrettyString()).isEmpty();
                  assertThat(issueCodes(report.get("warnings")))
                      .as(report.toPrettyString())
                      .doesNotContain(
                          "unknown_property",
                          "unknown_type",
                          "invalid_value",
                          "wrong_type",
                          "missing_required",
                          "missing_type");
                  var type = OpenApiSpec.YAML.readTree(yaml).path("type").asText();
                  if (List.of("Listing", "Form", "AppShell").contains(type)) {
                    var parsed = LOADER.parseTextReporting(yaml);
                    assertThat(parsed.problem()).isNull();
                    assertThat(parsed.component()).isNotNull();
                  }
                }));
      }
    }
    return tests.stream();
  }

  @Test
  void theListingSubtitleIsTheSummaryOrWhatTheOverridesSay() throws Exception {
    var spec = resource("clinic.yaml");
    var plain = OpenApiUi.generate(spec, null);
    var owners = tree(plain, "owners.yaml");
    var summary = owners.path("subtitle").asText("");
    var overridden =
        OpenApiUi.generate(
            spec,
            "resources:\n  owners:\n    subtitle: Everybody with a pet\n  pets:\n    subtitle: ''\n");
    assertThat(tree(overridden, "owners.yaml").path("subtitle").asText())
        .isEqualTo("Everybody with a pet");
    assertThat(tree(overridden, "owners-pets.yaml").has("subtitle")).isFalse();
    // its summary only repeats the title ("Owners"): no subtitle
    assertThat(summary).isEmpty();
  }

  @Test
  void theMenuOverrideOrdersTheMenuAndPicksTheHome() throws Exception {
    var result =
        OpenApiUi.generate(resource("swapi.json"), "menu: [people, /api/films, nowhere]\n");
    var app = tree(result, "app.yaml");
    assertThat(app.path("homeRoute").asText()).isEqualTo("people");
    var routes = new ArrayList<String>();
    app.path("menu").forEach(e -> routes.add(e.path("route").asText()));
    assertThat(routes.subList(0, 2)).containsExactly("people", "films");
    assertThat(routes).hasSize(6);
    assertThat(result.warnings()).anyMatch(w -> w.contains("nowhere"));
  }

  /**
   * Generation is deterministic: a mapping that names its {@code type} names it first, everywhere —
   * a {@code Map.of} with two entries (whose order changes from one JVM to the next) once rewrote
   * every page on each regeneration, with nothing changed in the document.
   */
  @Test
  void everyTypedMappingNamesItsTypeFirst() throws Exception {
    for (var result : List.of(swapi(), clinic(null))) {
      for (var file : result.files().entrySet()) {
        assertTypeFirst(file.getKey(), OpenApiSpec.YAML.readTree(file.getValue()));
      }
    }
  }

  private static void assertTypeFirst(String where, JsonNode node) {
    if (node.isObject()) {
      if (node.has("type") && node.get("type").isTextual()) {
        var first = node.fieldNames().next();
        if (first.equals("$schema")) {
          var names = node.fieldNames();
          names.next();
          first = names.next();
        }
        assertThat(first).as(where + ": " + node).isEqualTo("type");
      }
      node.forEach(child -> assertTypeFirst(where, child));
    } else if (node.isArray()) {
      node.forEach(child -> assertTypeFirst(where, child));
    }
  }

  /** The schema's own note on {@code $schema} (kept for editor IntelliSense) is not a problem. */
  private static List<String> issueCodes(JsonNode issues) {
    var out = new ArrayList<String>();
    issues.forEach(
        i -> {
          if (!i.path("message").asText().contains("\"$schema\"")) out.add(i.get("code").asText());
        });
    return out;
  }

  // ── the mapping
  // ─────────────────────────────────────────────────────────────────────────────────

  @Test
  void aCollectionGetsAListingARecordAnEditAndACreatePage() throws Exception {
    var r = swapi();
    assertThat(r.files())
        .containsKeys(
            "swapi.ui.yaml",
            "app.yaml",
            "routes.yaml",
            "sources.yaml",
            "people.yaml",
            "people-record.yaml",
            "people-edit.yaml",
            "people-new.yaml");
    var routes = new ArrayList<String>();
    tree(r, "routes.yaml").get("routes").forEach(x -> routes.add(x.get("route").asText()));
    // the common /api prefix is not part of the routes; `new` before the parameterised sibling
    assertThat(routes)
        .containsSubsequence("", "people", "people/new", "people/:id", "people/:id/edit");
    var menu = tree(r, "app.yaml").get("menu");
    assertThat(menu)
        .extracting(m -> m.get("label").asText())
        .contains("People", "Planets", "Films");
    var listing = tree(r, "people.yaml");
    assertThat(listing.get("rowRoute").asText()).isEqualTo("people/${row.id}");
    assertThat(listing.get("searchable").asBoolean()).isTrue();
    assertThat(listing.get("columns").get(0).get("id").asText()).isEqualTo("name");
  }

  @Test
  void theListingQueryReadsPagingSearchAndSortFromTheParameters() throws Exception {
    var list = source(swapi(), "swapi-people-list");
    assertThat(list.at("/source/url").asText())
        .isEqualTo(
            "https://swapi.mateu.io/api/people?page=${state.page ?? 0}&size=${state.size ?? 20}"
                + "&search=${state.searchText ?? ''}"
                + "&sort=${state.sort?.[0]?.fieldId ?? ''}${state.sort?.[0]?.direction === 'descending' ? ',desc' : ''}");
    assertThat(list.at("/source/itemsPath").asText()).isEqualTo("content");
    assertThat(list.get("totalPath").asText()).isEqualTo("totalElements");

    var owners = source(clinic(null), "pet-clinic-owners-list");
    // offset/limit, the server variable's default, the declared limit as the page size
    assertThat(owners.at("/source/url").asText())
        .startsWith(
            "https://clinic.example.com/v1/owners?offset=${(state.page ?? 0) * (state.size ?? 25)}"
                + "&limit=${state.size ?? 25}&q=${state.searchText ?? ''}&city=${state.city ?? ''}&status=${state.status ?? ''}");
    assertThat(owners.at("/source/itemsPath").asText()).isEqualTo("items");
    assertThat(owners.get("totalPath").asText()).isEqualTo("total");
  }

  @Test
  void theSchemaBecomesFields() throws Exception {
    var r = clinic(null);
    var newOwner = tree(r, "owners-new.yaml").at("/content/0/content");
    var byId = new java.util.LinkedHashMap<String, JsonNode>();
    newOwner.forEach(f -> byId.put(f.get("id").asText(), f));
    // readOnly (id, balance, createdAt) never typed; a nested object not shown; a list of texts
    // not offered (it could not be sent the same on both legs)
    assertThat(byId.keySet())
        .containsExactly("name", "email", "city", "status", "since", "vip", "password");
    assertThat(byId.get("name").get("label").asText()).isEqualTo("Full name");
    assertThat(byId.get("name").get("required").asBoolean()).isTrue();
    assertThat(byId.get("email").get("stereotype").asText()).isEqualTo("email");
    assertThat(byId.get("password").get("stereotype").asText()).isEqualTo("password");
    assertThat(byId.get("since").get("dataType").asText()).isEqualTo("date");
    assertThat(byId.get("since").get("description").asText())
        .isEqualTo("When they became a client");
    assertThat(byId.get("vip").get("dataType").asText()).isEqualTo("bool");
    assertThat(byId.get("status").get("stereotype").asText()).isEqualTo("radio");
    assertThat(byId.get("status").get("options"))
        .extracting(o -> o.get("label").asText())
        .containsExactly("Active", "On hold", "Archived");
    // a writeOnly field is never shown on the record
    var record = tree(r, "owners-record.yaml").at("/content/0/content");
    var shown = new ArrayList<String>();
    record.forEach(f -> shown.add(f.get("id").asText()));
    assertThat(shown).contains("id", "balance", "createdAt").doesNotContain("password", "address");
    record.forEach(f -> assertThat(f.get("readOnly").asBoolean()).isTrue());
    // six kinds of pet: a select, not radio buttons
    var pet = tree(r, "owners-pets-new.yaml").at("/content/0/content");
    assertThat(pet.get(1).get("stereotype").asText()).isEqualTo("select");
    assertThat(r.warnings())
        .anyMatch(w -> w.contains("`address` (a nested object) is not shown"))
        .anyMatch(w -> w.contains("cursor paging"))
        .anyMatch(w -> w.contains("/health: not mapped"));
  }

  @Test
  void nestedCollectionsAndActionsArePagesAndButtonsOfTheRecord() throws Exception {
    var r = clinic(null);
    var toolbar = tree(r, "owners-record.yaml").get("toolbar");
    var labels = new ArrayList<String>();
    toolbar.forEach(b -> labels.add(b.get("label").asText()));
    assertThat(labels)
        .containsExactly("Back", "Pets", "Archive", "Transfer to another vet", "Delete", "Edit");
    // the nested listing, under its parent's record, with the parent's id in its urls
    var pets = tree(r, "owners-pets.yaml");
    assertThat(pets.get("rowRoute").asText())
        .isEqualTo("owners/${state.ownerId}/pets/${row.petId}");
    assertThat(source(r, "pet-clinic-owners-pets-list").at("/source/url").asText())
        .isEqualTo("https://clinic.example.com/v1/owners/${state.ownerId}/pets");
    // an action with a body is a form; without one, a confirmed call
    var transfer = tree(r, "owners-transfer.yaml");
    assertThat(transfer.at("/content/0/content/0/id").asText()).isEqualTo("vet");
    assertThat(transfer.at("/content/0/content/0/required").asBoolean()).isTrue();
    var actions = tree(r, "owners-record.yaml").get("actions");
    assertThat(actions.get(0).get("id").asText()).isEqualTo("archive");
    assertThat(actions.get(0).get("confirmationRequired").asBoolean()).isTrue();
    // a collection action: a button of the listing
    assertThat(tree(r, "owners.yaml").get("toolbar"))
        .extracting(b -> b.get("label").asText())
        .contains("Import owners");
    // PATCH when there is no PUT
    assertThat(source(r, "pet-clinic-owners-update").at("/source/method").asText())
        .isEqualTo("PATCH");
  }

  // ── calls: proxy, authentication, step-up
  // ───────────────────────────────────────────────────────

  @Test
  void callsAreProxiedAndTheSecretNeverReachesTheBrowser() throws Exception {
    var r = clinic(null);
    var list = source(r, "pet-clinic-owners-list");
    assertThat(list.at("/source/proxy").asBoolean()).isTrue();
    assertThat(list.at("/source/headers/Authorization").asText())
        .isEqualTo("Bearer ${secret.PET_CLINIC_TOKEN}");

    // proxy: false → the browser calls the API itself, unless the call carries a secret
    var direct = clinic("proxy: false\nauth: {type: none}");
    assertThat(source(direct, "pet-clinic-owners-list").at("/source/proxy").asBoolean()).isFalse();
    assertThat(source(direct, "pet-clinic-owners-list").at("/source/headers").isMissingNode())
        .isTrue();
    var keyed =
        clinic(
            "proxy: false\nauth: {type: apiKey, header: X-Key, secret: CLINIC_KEY, methods: [POST, PATCH, DELETE]}");
    assertThat(source(keyed, "pet-clinic-owners-list").at("/source/proxy").asBoolean()).isFalse();
    assertThat(source(keyed, "pet-clinic-owners-create").at("/source/proxy").asBoolean()).isTrue();
    assertThat(source(keyed, "pet-clinic-owners-create").at("/source/headers/X-Key").asText())
        .isEqualTo("${secret.CLINIC_KEY}");
  }

  @Test
  void stepUpIsAskedPerOperationAndKeepsTheCallOnTheServer() throws Exception {
    var r =
        clinic(
            "proxy: false\nauth: {type: none}\nstepUp:\n  deleteOwner: {maxAge: PT2M, method: totp}\n");
    var delete = source(r, "pet-clinic-owners-delete");
    assertThat(delete.at("/stepUp/maxAge").asText()).isEqualTo("PT2M");
    assertThat(delete.at("/source/proxy").asBoolean()).isTrue();
    assertThat(source(r, "pet-clinic-owners-get").has("stepUp")).isFalse();
  }

  @Test
  void theOverridesRenameHideAndExclude() throws Exception {
    var r = swapi().files().keySet();
    assertThat(r).contains("films.yaml");
    var custom =
        OpenApiUi.generate(
            resource("swapi.json"),
            """
            api: sw
            basePath: /galaxy
            resources:
              films: {exclude: true}
              people:
                label: Characters
                singular: Character
                columns: [name, gender]
                filters: []
            """);
    assertThat(custom.files()).doesNotContainKey("films.yaml").containsKey("sw.ui.yaml");
    assertThat(tree(custom, "sw.ui.yaml").get("basePath").asText()).isEqualTo("/galaxy");
    var people = tree(custom, "people.yaml");
    assertThat(people.get("title").asText()).isEqualTo("Characters");
    assertThat(people.get("columns"))
        .extracting(c -> c.get("id").asText())
        .containsExactly("name", "gender");
    assertThat(tree(custom, "people-new.yaml").get("title").asText()).isEqualTo("New character");
  }

  // ── the bodies
  // ──────────────────────────────────────────────────────────────────────────────────

  @Test
  void aBodyIsValidJsonWhateverTheUserTyped() throws Exception {
    var body = source(swapi(), "swapi-people-update").at("/source/body").asText();
    var state = new java.util.HashMap<String, Object>();
    state.put("name", "Luke \"farm boy\" Skywalker\n");
    state.put("height", 172);
    state.put("filmIds", List.of(1, 2, 3));
    // the server's leg: values JSON-escaped one by one
    var filled =
        TemplateInterpolator.interpolate(body, state, k -> null, TemplateInterpolator::jsonEscape);

    var json = OM.readTree(filled);
    assertThat(json.get("name").asText()).isEqualTo("Luke \"farm boy\" Skywalker\n");
    assertThat(json.get("height").asInt()).isEqualTo(172);
    assertThat(json.get("mass").isNull()).isTrue();
    assertThat(json.get("filmIds")).hasSize(3);
    // readOnly in the overrides: never in the form, but sent back as it came
    assertThat(json.has("homeworldName")).isTrue();
  }

  // ── refusals
  // ────────────────────────────────────────────────────────────────────────────────────

  @Test
  void whatIsNotOpenApi3IsRefusedWithAReason() {
    assertThatThrownBy(() -> OpenApiUi.generate("swagger: '2.0'\npaths: {}\n", null))
        .hasMessageContaining("Swagger 2.0");
    assertThatThrownBy(() -> OpenApiUi.generate("hello: world\n", null))
        .hasMessageContaining("no `paths`");
  }

  // ── the command line
  // ────────────────────────────────────────────────────────────────────────────

  @Test
  void theCommandLineNeverOverwritesAFileItDidNotWrite(@TempDir Path out) throws Exception {
    Files.writeString(out.resolve("people.yaml"), "type: Listing\ntitle: mine\n");
    var report =
        OpenApiUiCli.write(
            resource("swapi.json"), resource("swapi-overrides.yaml"), out, false, false);
    assertThat(report).anyMatch(l -> l.startsWith("skipped") && l.contains("people.yaml"));
    assertThat(Files.readString(out.resolve("people.yaml"))).contains("title: mine");
    assertThat(Files.readString(out.resolve("planets.yaml"))).startsWith(OpenApiUi.HEADER);
    var again =
        OpenApiUiCli.write(
            resource("swapi.json"), resource("swapi-overrides.yaml"), out, false, false);
    assertThat(again).anyMatch(l -> l.startsWith("unchanged") && l.contains("planets.yaml"));
    OpenApiUiCli.write(resource("swapi.json"), resource("swapi-overrides.yaml"), out, true, false);
    assertThat(Files.readString(out.resolve("people.yaml"))).startsWith(OpenApiUi.HEADER);
    var dry = out.resolve("dry");
    OpenApiUiCli.write(resource("swapi.json"), null, dry, false, true);
    assertThat(Files.exists(dry)).isFalse();
  }

  // ── the overrides schema
  // ────────────────────────────────────────────────────────────────────────

  /** Every key the tests' overrides use is declared by the published schema (and vice versa). */
  @Test
  void theOverridesSchemaDeclaresWhatTheGeneratorReads() throws Exception {
    var schema =
        OM.readTree(
            OpenApiUi.class.getResourceAsStream("/META-INF/mateu/openapi-overrides-schema.json"));
    var top = schema.get("properties");
    var defs = schema.get("$defs");
    var resource = defs.at("/resource/properties");
    for (var key :
        List.of(
            "api",
            "title",
            "subtitle",
            "basePath",
            "baseUrl",
            "proxy",
            "auth",
            "paging",
            "sort",
            "stepUp",
            "resources")) {
      assertThat(top.has(key)).as(key).isTrue();
    }
    for (var key :
        List.of(
            "exclude",
            "label",
            "singular",
            "icon",
            "idField",
            "titleField",
            "columns",
            "hidden",
            "readOnly",
            "filters",
            "paging",
            "sort")) {
      assertThat(resource.has(key)).as(key).isTrue();
    }
    for (var key : List.of("type", "header", "secret", "methods")) {
      assertThat(defs.at("/auth/properties").has(key)).as(key).isTrue();
    }
    for (var key :
        List.of(
            "style",
            "page",
            "size",
            "offset",
            "limit",
            "oneBased",
            "pageSize",
            "itemsPath",
            "totalPath")) {
      assertThat(defs.at("/paging/properties").has(key)).as(key).isTrue();
    }
    var overrides = OpenApiSpec.YAML.readTree(resource("swapi-overrides.yaml"));
    overrides.fieldNames().forEachRemaining(k -> assertThat(top.has(k)).as(k).isTrue());
  }
}
