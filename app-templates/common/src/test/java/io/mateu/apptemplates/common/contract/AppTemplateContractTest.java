package io.mateu.apptemplates.common.contract;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

class AppTemplateContractTest {

  static final String HEAD = "apiVersion: mateu.io/app-template/v1alpha1\n";

  @TempDir Path dir;

  @Test
  void everyCommonModuleLoadsOnItsOwn() {
    for (var module : List.of("identity", "settings", "audit", "notifications", "home")) {
      var contract = AppTemplateContract.load(Path.of("modules", module + ".yaml"));
      assertThat(contract.resources().size() + contract.views().size()).as(module).isPositive();
    }
  }

  @Test
  void includesAreResolvedRelativeToTheIncludingFile() throws Exception {
    Files.createDirectories(dir.resolve("mods"));
    Files.writeString(dir.resolve("mods/a.yaml"), HEAD + """
        kind: AppTemplateModule
        id: a
        backend:
          resources:
            - name: things
              entity: Thing
              key: id
              fields: {id: {type: string}}
              operations: [list]
        """);
    Files.writeString(dir.resolve("app.yaml"), HEAD + """
        kind: AppTemplate
        id: app
        title: App
        include: [mods/a.yaml]
        backend:
          basePath: /api
          resources: []
        """);

    var contract = AppTemplateContract.load(dir.resolve("app.yaml"));

    assertThat(contract.resource("things")).isPresent();
    assertThat(contract.requireResource("things").offers("list")).isTrue();
    assertThat(contract.requireResource("things").offers("delete")).isFalse();
  }

  @Test
  void aCycleAndADuplicateAreRefused() throws Exception {
    Files.writeString(dir.resolve("a.yaml"), HEAD + "kind: AppTemplateModule\nid: a\ninclude: [b.yaml]\n");
    Files.writeString(dir.resolve("b.yaml"), HEAD + "kind: AppTemplateModule\nid: b\ninclude: [a.yaml]\n");
    assertThatThrownBy(() -> AppTemplateContract.load(dir.resolve("a.yaml")))
        .hasMessageContaining("cycle");

    var resource = "      - {name: things, entity: Thing, key: id, fields: {id: {type: string}}, operations: [list]}\n";
    Files.writeString(dir.resolve("c.yaml"), HEAD + "kind: AppTemplateModule\nid: c\nbackend:\n  resources:\n" + resource);
    Files.writeString(dir.resolve("d.yaml"), HEAD + "kind: AppTemplate\nid: d\ntitle: D\ninclude: [c.yaml]\nbackend:\n  resources:\n" + resource);
    assertThatThrownBy(() -> AppTemplateContract.load(dir.resolve("d.yaml")))
        .hasMessageContaining("things");
  }

  @Test
  void anotherApiVersionIsRefused() throws Exception {
    Files.writeString(dir.resolve("x.yaml"), "apiVersion: mateu.io/app-template/v9\nkind: AppTemplate\nid: x\n");
    assertThatThrownBy(() -> AppTemplateContract.load(dir.resolve("x.yaml")))
        .hasMessageContaining("apiVersion");
  }

  @Test
  void fieldTypesAreCheckedAgainstTheirValues() throws Exception {
    var json = new ObjectMapper();
    var status = new FieldSpec("enum", List.of("A", "B"), null, null, null, false, false, false, false, false, false, null, null);
    assertThat(ContractVerifier.typeProblem(status, json.readTree("\"A\""))).isNull();
    assertThat(ContractVerifier.typeProblem(status, json.readTree("\"C\""))).contains("one of");
  }
}
