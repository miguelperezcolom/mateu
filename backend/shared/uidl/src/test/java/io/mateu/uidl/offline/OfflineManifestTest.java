package io.mateu.uidl.offline;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

/** The authoring types of offline operation: their defaults and the fluent manifest builder. */
class OfflineManifestTest {

  record Row(String id) {}

  static class Source implements SyncSource<Row> {
    @Override
    public Class<Row> type() {
      return Row.class;
    }
  }

  @Test
  void aDatasetEntryTakesTheAnnotationDefaultsAndEveryOptionReturnsACopy() {
    var plain = OfflineManifest.Dataset.down("products", Source.class);
    assertThat(plain.direction()).isEqualTo(SyncDirection.DOWN);
    assertThat(plain.source()).isEqualTo(Source.class.getName());
    assertThat(plain.conflicts()).isEqualTo(ConflictPolicy.ASK);
    assertThat(plain.preload()).isEqualTo(Preload.ALWAYS);
    assertThat(plain.maxRecords()).isEqualTo(10000);
    assertThat(plain.fileFields()).isEmpty();

    var tuned =
        OfflineManifest.Dataset.both("orders", Source.class)
            .key("code")
            .conflicts(ConflictPolicy.MERGE_FIELDS)
            .keepFor("7d")
            .refuseStale(true)
            .wipeOnSignOut(true)
            .maxRecords(50)
            .preload(Preload.ON_DEMAND)
            .fileFields("photo")
            .covers(Row.class);
    assertThat(tuned.key()).isEqualTo("code");
    assertThat(tuned.conflicts()).isEqualTo(ConflictPolicy.MERGE_FIELDS);
    assertThat(tuned.keepFor()).isEqualTo("7d");
    assertThat(tuned.refuseStale()).isTrue();
    assertThat(tuned.wipeOnSignOut()).isTrue();
    assertThat(tuned.maxRecords()).isEqualTo(50);
    assertThat(tuned.preload()).isEqualTo(Preload.ON_DEMAND);
    assertThat(tuned.fileFields()).containsExactly("photo");
    assertThat(tuned.covers()).containsExactly(Row.class.getName());
    assertThat(OfflineManifest.Dataset.up("readings", Source.class).keepAfterPush(true))
        .satisfies(
            d -> {
              assertThat(d.direction()).isEqualTo(SyncDirection.UP);
              assertThat(d.keepAfterPush()).isTrue();
            });
  }

  @Test
  void theBuilderCollectsDatasetsAndScreens() {
    var manifest =
        OfflineManifest.builder()
            .mount("/field")
            .dataset(OfflineManifest.Dataset.down("products", Source.class))
            .screen("/products", "products")
            .build();
    assertThat(manifest.mount()).isEqualTo("/field");
    assertThat(manifest.datasets()).hasSize(1);
    assertThat(manifest.screens())
        .containsExactly(new OfflineManifest.Screen("/products", "products"));
    assertThat(new OfflineManifest(null, null, null).datasets()).isEmpty();
  }

  @Test
  void aSourcePullsNothingAndTakesNoChangesByDefault() {
    var source = new Source();
    assertThat(source.pull("c", 10, null)).isEqualTo(SyncPage.unchanged("c"));
    assertThat(source.estimate(null)).isNull();
    assertThatThrownBy(() -> source.push(null, null))
        .isInstanceOf(UnsupportedOperationException.class);
    var full = SyncPage.full(List.of(new Row("a")), "h");
    assertThat(full.resetRequired()).isTrue();
    assertThat(SyncPage.<Row>builder().build().upserts()).isEmpty();
  }

  @Test
  void aChangeKeepsAFieldTheDeviceCleared() {
    var changed = new HashMap<String, Object>();
    changed.put("notes", null);
    var change =
        RecordChange.<Row>builder().key("a").op(ChangeOp.UPDATE).changedFields(changed).build();
    assertThat(change.changedFields()).containsKey("notes");
    assertThat(RecordChange.<Row>builder().build().changedFields()).isEmpty();
  }

  @Test
  void outcomes() {
    assertThat(PushOutcome.accepted(1, "x")).isEqualTo(new PushOutcome.Accepted(1, "x"));
    assertThat(PushOutcome.rejected("no")).isEqualTo(new PushOutcome.Rejected("no", Map.of()));
    assertThat(new PushOutcome.Rejected("no", null).fieldErrors()).isEmpty();
    assertThat(PushOutcome.conflict("x", 2)).isEqualTo(new PushOutcome.Conflict("x", 2));
  }

  @OfflineDataset(name = "a", direction = SyncDirection.BOTH, keepFor = "1h", fileFields = "photo")
  static class Annotated extends Source {}

  @Test
  void aDefinitionFromTheAnnotation() {
    var definition =
        OfflineDatasetDefinition.of(
            Annotated.class.getAnnotation(OfflineDataset.class), new Annotated());
    assertThat(definition.name()).isEqualTo("a");
    assertThat(definition.keepFor()).isEqualTo("1h");
    assertThat(definition.fileFields()).containsExactly("photo");
    assertThat(definition.preload()).isEqualTo(Preload.ALWAYS);
    var empty = OfflineDatasetDefinition.builder().name("b").build();
    assertThat(empty.direction()).isEqualTo(SyncDirection.DOWN);
    assertThat(empty.covers()).isEmpty();
  }
}
