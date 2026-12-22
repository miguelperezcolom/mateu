package io.mateu.apptemplates.common.settings;

import io.mateu.apptemplates.common.backend.Backend;
import io.mateu.apptemplates.common.backend.Query;
import io.mateu.uidl.annotations.Hidden;
import io.mateu.uidl.annotations.InlineEditing;
import io.mateu.uidl.annotations.Label;
import io.mateu.uidl.annotations.Overline;
import io.mateu.uidl.annotations.ReadOnly;
import io.mateu.uidl.annotations.Stereotype;
import io.mateu.uidl.annotations.Subtitle;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.annotations.Toolbar;
import io.mateu.uidl.data.ButtonStyle;
import io.mateu.uidl.data.FieldStereotype;
import io.mateu.uidl.data.Message;
import io.mateu.uidl.data.Option;
import io.mateu.uidl.data.RecordSwitcher;
import io.mateu.uidl.data.SwitcherType;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.PostHydrationHandler;
import io.mateu.uidl.interfaces.RecordSwitcherSupplier;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import org.springframework.beans.factory.annotation.Autowired;

/**
 * Layered settings — the context switcher of «Settings with inherited levels» picks the level;
 * the settings are a data-driven table (a new setting is a new row on the backend, no code here):
 * each row says its effective value and where it comes from. Changing a value sets it at this
 * level; clearing it resets it, so the level above shows through again.
 *
 * <p>The page template (#1615) draws ONE FIELD per setting with Override / Reset field actions —
 * right for a fixed set of settings. A template must take any set its backend answers, hence the
 * table; the rule and the wording are the same.
 *
 * <p>The inline-edited grid always offers Add row / delete / reorder (no fixed-rows option yet —
 * a renderer gap reported with the template): a deleted row means «reset this setting here», a
 * reorder changes nothing, and an added row is ignored with a warning (settings are defined by
 * the backend, not typed in).
 */
@Overline("Settings")
@Title("Settings")
@Subtitle("A value set at a lower level wins. Clear a value to inherit it again.")
public class SettingsPage implements RecordSwitcherSupplier, PostHydrationHandler {

  @Autowired Backend backend;

  @Hidden public String scope;

  @InlineEditing
  @Stereotype(FieldStereotype.grid)
  @Label("")
  public List<SettingRow> settings = new ArrayList<>();

  /** One row of the table: the setting, its effective value (editable) and its origin. */
  public record SettingRow(
      @Hidden String key,
      @ReadOnly String group,
      @ReadOnly String setting,
      String value,
      @ReadOnly @Label("Comes from") String origin) {}

  public SettingsPage() {}

  @Override
  public void onHydrated(HttpRequest httpRequest) {
    if (settings == null || settings.isEmpty()) {
      load();
    }
  }

  void load() {
    if (scope == null || scope.isBlank()) {
      scope = levels().isEmpty() ? null : (String) levels().get(levels().size() > 1 ? 1 : 0).value();
    }
    settings =
        new ArrayList<>(
            backend.port("settings", Setting.class)
                .list(Query.all().withParam("scope", scope))
                .items()
                .stream()
                .map(s -> new SettingRow(s.key(), s.group(), s.label(), s.value(), s.origin()))
                .toList());
  }

  List<Option> levels() {
    return backend.port("setting-scopes", SettingScope.class).list(Query.all()).items().stream()
        .map(s -> new Option(s.id(), s.label()))
        .toList();
  }

  // ── the level switcher in the header ────────────────────────────────────────────────────

  @Override
  public RecordSwitcher switcher(HttpRequest httpRequest) {
    if (settings.isEmpty()) {
      load();
    }
    return new RecordSwitcher(levels(), scope, SwitcherType.context, "Level", false, false);
  }

  @Override
  public Object switchTo(String value, HttpRequest httpRequest) {
    scope = value;
    load();
    return this;
  }

  // ── save ────────────────────────────────────────────────────────────────────────────────

  @Toolbar(buttonStyle = ButtonStyle.primary)
  public Object save() {
    var port = backend.port("settings", Setting.class);
    var current = port.list(Query.all().withParam("scope", scope)).items();
    int changed = 0;
    int ignored = 0;
    var kept = settings.stream().map(SettingRow::key).filter(Objects::nonNull).toList();
    for (var before : current) {
      if (before.setHere() && !kept.contains(before.key())) {
        // the row was deleted: take the override away, the level above shows through again
        port.act(before.key(), "reset", Map.of(), Map.of("scope", scope));
        changed++;
      }
    }
    for (var row : settings) {
      if (row.key() == null || row.key().isBlank()) {
        ignored++;
        continue;
      }
      var before =
          current.stream().filter(s -> s.key().equals(row.key())).findFirst().orElse(null);
      if (before == null) {
        continue;
      }
      var cleared = row.value() == null || row.value().isBlank();
      if (cleared && before.setHere()) {
        port.act(row.key(), "reset", Map.of(), Map.of("scope", scope));
        changed++;
      } else if (!cleared && !Objects.equals(row.value(), before.value())) {
        port.update(row.key(), withValue(before, row.value()), Map.of("scope", scope));
        changed++;
      }
    }
    load();
    var text =
        changed == 0
            ? "Nothing to save"
            : changed + (changed == 1 ? " setting" : " settings") + " saved";
    if (ignored > 0) {
      return List.of(
          this,
          Message.warning(text + " — new rows are ignored: the backend defines the settings"));
    }
    return List.of(this, changed == 0 ? new Message(text) : Message.success(text));
  }

  @Toolbar
  @Label("Reload")
  public Object reload() {
    load();
    return this;
  }

  static Setting withValue(Setting s, String value) {
    return new Setting(
        s.key(), s.label(), s.group(), s.valueType(), s.choices(), value, s.source(),
        s.sourceLabel(), s.setHere(), s.overrides());
  }
}
