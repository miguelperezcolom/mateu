package io.mateu.apptemplates.common.settings;

import io.mateu.apptemplates.common.backend.ActionResult;
import io.mateu.apptemplates.common.backend.BackendException;
import io.mateu.apptemplates.common.backend.BatchResult;
import io.mateu.apptemplates.common.backend.PageResult;
import io.mateu.apptemplates.common.backend.Query;
import io.mateu.apptemplates.common.backend.ResourcePort;
import io.mateu.apptemplates.common.backend.memory.AuditTrail;
import io.mateu.apptemplates.common.contract.AccessSpec;
import io.mateu.apptemplates.common.contract.ResourceSpec;
import io.mateu.apptemplates.common.security.Callers;
import io.mateu.apptemplates.common.settings.Setting.ValueType;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Layered settings in memory: each level (instance → organization → team → user) sets some values;
 * the lowest level that sets one wins. Answers the {@code settings} resource of the contract: the
 * effective value at {@code scope} and where it comes from; update = set it at {@code scope}
 * (a blank value resets it); actions {@code override} (pin the inherited value here) and
 * {@code reset} (drop the override).
 */
public class InMemorySettings implements ResourcePort<Setting> {

  /** A setting the app knows about. Adding one is adding a definition: the screen is data-driven. */
  public record Definition(
      String key, String label, String group, ValueType valueType, List<String> choices) {}

  private final ResourceSpec spec;
  private final AuditTrail audit;
  private final List<SettingScope> scopes;
  private final List<Definition> definitions;
  private final Map<String, Map<String, String>> values = new ConcurrentHashMap<>();

  public InMemorySettings(
      ResourceSpec spec, AuditTrail audit, List<SettingScope> scopes, List<Definition> definitions) {
    this.spec = spec;
    this.audit = audit;
    this.scopes = List.copyOf(scopes);
    this.definitions = List.copyOf(definitions);
    scopes.forEach(s -> values.put(s.id(), new ConcurrentHashMap<>()));
  }

  /** Sets a value at a level, for the sample data. */
  public InMemorySettings set(String scope, String key, String value) {
    values.get(requireScope(scope).id()).put(key, value);
    return this;
  }

  public List<SettingScope> scopes() {
    return scopes;
  }

  @Override
  public String name() {
    return spec.name();
  }

  @Override
  public Class<Setting> type() {
    return Setting.class;
  }

  @Override
  public PageResult<Setting> list(Query query) {
    var scope = requireScope(query.params().get("scope"));
    var text = query.q() == null ? "" : query.q().toLowerCase(Locale.ROOT);
    var rows =
        definitions.stream()
            .filter(d -> text.isBlank() || (d.label() + " " + d.group()).toLowerCase(Locale.ROOT).contains(text))
            .filter(d -> query.filters().get("group") == null || query.filters().get("group").equals(d.group()))
            .map(d -> effective(d, scope))
            .toList();
    int from = Math.min(query.page() * query.size(), rows.size());
    int to = Math.min(from + query.size(), rows.size());
    return new PageResult<>(rows.subList(from, to), rows.size());
  }

  @Override
  public Optional<Setting> get(String key, Map<String, String> params) {
    var scope = requireScope(params.get("scope"));
    return definition(key).map(d -> effective(d, scope));
  }

  @Override
  public Setting create(Setting item) {
    throw new BackendException(405, "Settings are not created: add a definition");
  }

  @Override
  public Setting update(String key, Setting item, Map<String, String> params) {
    check(spec.accessFor("update"), "change settings");
    var scope = requireScope(params.get("scope"));
    var definition = definition(key).orElseThrow(() -> BackendException.notFound("Setting " + key));
    var before = effective(definition, scope);
    var value = item.value() == null ? null : item.value().trim();
    if (value == null || value.isEmpty()) {
      values.get(scope.id()).remove(key);
    } else {
      values.get(scope.id()).put(key, validate(definition, value));
    }
    var after = effective(definition, scope);
    if (audit != null) {
      audit.record(
          Callers.current().name(),
          "update",
          "Setting",
          key,
          definition.label() + " at " + scope.label() + ": " + before.value() + " → " + after.value(),
          "SUCCESS",
          List.of(new AuditTrail.Change(key, before.value(), after.value())));
    }
    return after;
  }

  @Override
  public void delete(String key) {
    throw new BackendException(405, "Settings are not deleted: reset them");
  }

  @Override
  public ActionResult act(
      String key, String action, Map<String, Object> input, Map<String, String> params) {
    var scope = requireScope(params.get("scope"));
    var definition = definition(key).orElseThrow(() -> BackendException.notFound("Setting " + key));
    check(spec.action(action).map(a -> a.access()).orElse(null), action + " settings");
    var current = effective(definition, scope);
    switch (action) {
      case "override" -> {
        if (current.setHere()) {
          throw BackendException.badRequest(definition.label() + " is already set at " + scope.label());
        }
        values.get(scope.id()).put(key, current.value() == null ? "" : current.value());
      }
      case "reset" -> {
        if (!current.setHere()) {
          throw BackendException.badRequest(definition.label() + " is inherited: nothing to reset");
        }
        values.get(scope.id()).remove(key);
      }
      default -> throw BackendException.notFound("Action " + action + " of settings");
    }
    var after = effective(definition, scope);
    if (audit != null) {
      audit.record(Callers.current().name(), action, "Setting", key,
          definition.label() + " " + action + " at " + scope.label(), "SUCCESS", List.of());
    }
    return new ActionResult(
        "override".equals(action)
            ? definition.label() + " is now set at " + scope.label()
            : definition.label() + " is back to " + after.origin().toLowerCase(Locale.ROOT),
        after);
  }

  @Override
  public BatchResult actOnSelection(List<String> keys, String action, Map<String, Object> input) {
    throw BackendException.badRequest(action + " does not apply to a selection");
  }

  @Override
  public ActionResult actOnCollection(String action, Map<String, Object> input) {
    throw BackendException.badRequest(action + " needs a setting");
  }

  @Override
  public <C> PageResult<C> children(String key, String child, Class<C> type, int page, int size) {
    throw BackendException.notFound("settings/" + child);
  }

  // ── the inheritance rule ────────────────────────────────────────────────────────────────

  Setting effective(Definition d, SettingScope at) {
    var chain = chainTo(at); // most general first, ending at `at`
    SettingScope source = null;
    SettingScope hidden = null;
    for (var level : chain) {
      if (values.get(level.id()).containsKey(d.key())) {
        if (level != at) {
          hidden = level;
        }
        source = level;
      }
    }
    var setHere = source == at;
    return new Setting(
        d.key(),
        d.label(),
        d.group(),
        d.valueType(),
        d.choices() == null ? List.of() : d.choices(),
        source == null ? null : values.get(source.id()).get(d.key()),
        source == null ? null : source.id(),
        source == null ? null : source.label(),
        setHere,
        setHere && hidden != null ? hidden.label() + ": " + values.get(hidden.id()).get(d.key()) : null);
  }

  private List<SettingScope> chainTo(SettingScope at) {
    var chain = new ArrayList<SettingScope>();
    for (var s = at; s != null; s = s.parent() == null ? null : scope(s.parent()).orElse(null)) {
      chain.add(0, s);
    }
    return chain;
  }

  private Optional<SettingScope> scope(String id) {
    return scopes.stream().filter(s -> s.id().equals(id)).findFirst();
  }

  private SettingScope requireScope(String id) {
    if (id == null || id.isBlank()) {
      throw BackendException.badRequest("Settings need the parameter scope");
    }
    return scope(id).orElseThrow(() -> BackendException.notFound("Setting level " + id));
  }

  private Optional<Definition> definition(String key) {
    return definitions.stream().filter(d -> d.key().equals(key)).findFirst();
  }

  private static String validate(Definition d, String value) {
    switch (d.valueType()) {
      case integer -> {
        try {
          Integer.parseInt(value);
        } catch (NumberFormatException e) {
          throw BackendException.badRequest(d.label() + " must be a whole number");
        }
      }
      case bool -> {
        if (!value.equalsIgnoreCase("true") && !value.equalsIgnoreCase("false")) {
          throw BackendException.badRequest(d.label() + " must be true or false");
        }
        return value.toLowerCase(Locale.ROOT);
      }
      case choice -> {
        if (d.choices() != null && !d.choices().contains(value)) {
          throw BackendException.badRequest(d.label() + " must be one of " + String.join(", ", d.choices()));
        }
      }
      default -> {
        // free text
      }
    }
    return value;
  }

  private static void check(AccessSpec access, String what) {
    if (!AccessSpec.allows(access, Callers.current().roles())) {
      throw BackendException.forbidden(what);
    }
  }

  /** The values set at each level, for tests. */
  Map<String, Map<String, String>> snapshot() {
    var out = new LinkedHashMap<String, Map<String, String>>();
    values.forEach((k, v) -> out.put(k, Map.copyOf(v)));
    return out;
  }
}
