package io.mateu.mdd.redwoodshowcase.ui.settings;

import io.mateu.uidl.annotations.FieldAction;
import io.mateu.uidl.annotations.Hidden;
import io.mateu.uidl.annotations.Label;
import io.mateu.uidl.annotations.Overline;
import io.mateu.uidl.annotations.Section;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.annotations.Toolbar;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.ButtonStyle;
import io.mateu.uidl.data.FieldActionEvent;
import io.mateu.uidl.data.Message;
import io.mateu.uidl.data.Option;
import io.mateu.uidl.data.RecordSwitcher;
import io.mateu.uidl.data.SwitcherType;
import io.mateu.uidl.interfaces.DescriptionSupplier;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.ReadOnlySupplier;
import io.mateu.uidl.interfaces.RecordSwitcherSupplier;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * The «Settings with inherited levels» template: one setting, four levels — instance, group,
 * project, user; the lower level wins. The header's context switcher picks the level being edited;
 * every field shows its EFFECTIVE value and says where it comes from ("Inherited from Group ·
 * Platform team" / "Set here — overrides Instance: 30"). An inherited field is read-only until the
 * user overrides it at this level; Reset drops the override and the inherited value shows again.
 * Documented in doc/…/ux-patterns/inherited-settings.md; the same screen in YAML is the gallery
 * page tpl-inherited-settings.
 */
@UI("/inherited-settings-demo")
@Overline("Settings")
@Title("Workspace settings")
public class LayeredSettings
    implements RecordSwitcherSupplier, DescriptionSupplier, ReadOnlySupplier {

  /** The levels, most general first; a value set lower down wins. */
  static final List<Option> LEVELS =
      List.of(
          new Option("instance", "Instance"),
          new Option("group", "Group · Platform team"),
          new Option("project", "Project · Storefront"),
          new Option("user", "User · you"));

  static final List<String> SETTINGS =
      List.of("retentionDays", "defaultBranch", "requiredApprovals", "timeZone", "digest");

  /** What each level sets (a static store shared by every request): level → setting → value. */
  static final Map<String, Map<String, String>> STORE = new ConcurrentHashMap<>();

  static {
    STORE.put(
        "instance",
        new ConcurrentHashMap<>(
            Map.of(
                "retentionDays", "30",
                "defaultBranch", "main",
                "requiredApprovals", "1",
                "timeZone", "UTC",
                "digest", "Weekly")));
    STORE.put(
        "group", new ConcurrentHashMap<>(Map.of("retentionDays", "90", "requiredApprovals", "2")));
    STORE.put("project", new ConcurrentHashMap<>(Map.of("defaultBranch", "release")));
    STORE.put("user", new ConcurrentHashMap<>(Map.of("timeZone", "Europe/Madrid")));
  }

  @Hidden String level = "project";

  @Section("Code and reviews")
  @Label("Keep build logs (days)")
  @FieldAction(method = "override", label = "Override")
  @FieldAction(method = "reset", label = "Reset")
  String retentionDays;

  @Section("Code and reviews")
  @FieldAction(method = "override", label = "Override")
  @FieldAction(method = "reset", label = "Reset")
  String defaultBranch;

  @Section("Code and reviews")
  @Label("Approvals before merging")
  @FieldAction(method = "override", label = "Override")
  @FieldAction(method = "reset", label = "Reset")
  String requiredApprovals;

  @Section("Notifications")
  @FieldAction(method = "override", label = "Override")
  @FieldAction(method = "reset", label = "Reset")
  String timeZone;

  @Section("Notifications")
  @Label("Email digest")
  @FieldAction(method = "override", label = "Override")
  @FieldAction(method = "reset", label = "Reset")
  String digest;

  public LayeredSettings() {
    load();
  }

  // ── the level switcher in the header ────────────────────────────────────────────────────

  @Override
  public RecordSwitcher switcher(HttpRequest httpRequest) {
    return new RecordSwitcher(LEVELS, level, SwitcherType.context, "Level", false, false);
  }

  @Override
  public Object switchTo(String value, HttpRequest httpRequest) {
    // a real application also asks here whether this user may see and change that level
    level = value;
    load();
    return this;
  }

  // ── where each value comes from ─────────────────────────────────────────────────────────

  @Override
  public String description(String memberName, HttpRequest httpRequest) {
    if (!SETTINGS.contains(memberName)) {
      return null;
    }
    var here = own().get(memberName);
    var above = inheritedFrom(memberName, level);
    if (here != null) {
      return above == null
          ? "Set here"
          : "Set here — overrides " + labelOf(above) + ": " + STORE.get(above).get(memberName);
    }
    return "Inherited from " + labelOf(source(memberName, level));
  }

  @Override
  public boolean isReadOnly(String memberName, HttpRequest httpRequest) {
    return SETTINGS.contains(memberName) && !own().containsKey(memberName);
  }

  // ── override, reset, save ───────────────────────────────────────────────────────────────

  public Object override(FieldActionEvent event) {
    var setting = event.fieldId();
    if (!SETTINGS.contains(setting)) {
      return Message.error("No such setting");
    }
    if (own().containsKey(setting)) {
      return Message.warning("Already set at this level — edit it and save");
    }
    own().put(setting, effective(setting, level));
    load();
    return List.of(this, Message.success("Now set at " + labelOf(level)));
  }

  public Object reset(FieldActionEvent event) {
    var setting = event.fieldId();
    if (!SETTINGS.contains(setting)) {
      return Message.error("No such setting");
    }
    if ("instance".equals(level)) {
      return Message.warning("The instance level has nothing to inherit from");
    }
    if (own().remove(setting) == null) {
      return Message.warning("Nothing to reset: the value is inherited");
    }
    load();
    return List.of(
        this,
        Message.success("Back to the value of " + labelOf(source(setting, level))));
  }

  @Toolbar(buttonStyle = ButtonStyle.primary)
  public Object save() {
    var values = values();
    values.forEach(
        (setting, value) -> {
          if (own().containsKey(setting) && value != null) {
            own().put(setting, value);
          }
        });
    load();
    return List.of(this, Message.success("Saved at " + labelOf(level)));
  }

  // ── the inheritance rule ────────────────────────────────────────────────────────────────

  /** What this level sets. The level is page state, so it comes back from the browser. */
  Map<String, String> own() {
    var values = STORE.get(level);
    if (values == null) {
      throw new IllegalArgumentException("No such level");
    }
    return values;
  }

  void load() {
    retentionDays = effective("retentionDays", level);
    defaultBranch = effective("defaultBranch", level);
    requiredApprovals = effective("requiredApprovals", level);
    timeZone = effective("timeZone", level);
    digest = effective("digest", level);
  }

  Map<String, String> values() {
    var values = new LinkedHashMap<String, String>();
    values.put("retentionDays", retentionDays);
    values.put("defaultBranch", defaultBranch);
    values.put("requiredApprovals", requiredApprovals);
    values.put("timeZone", timeZone);
    values.put("digest", digest);
    return values;
  }

  /** The level whose value applies at {@code at}: the lowest one, up to {@code at}, that sets it. */
  static String source(String setting, String at) {
    String found = null;
    for (var l : LEVELS) {
      var id = (String) l.value();
      if (STORE.get(id).containsKey(setting)) {
        found = id;
      }
      if (id.equals(at)) {
        break;
      }
    }
    return found;
  }

  /** The level an override at {@code at} hides: the source just above it. */
  static String inheritedFrom(String setting, String at) {
    String above = null;
    for (var l : LEVELS) {
      var id = (String) l.value();
      if (id.equals(at)) {
        break;
      }
      if (STORE.get(id).containsKey(setting)) {
        above = id;
      }
    }
    return above;
  }

  static String effective(String setting, String at) {
    var source = source(setting, at);
    return source == null ? null : STORE.get(source).get(setting);
  }

  static String labelOf(String level) {
    return LEVELS.stream()
        .filter(l -> l.value().equals(level))
        .map(Option::label)
        .findFirst()
        .orElse(level);
  }
}
