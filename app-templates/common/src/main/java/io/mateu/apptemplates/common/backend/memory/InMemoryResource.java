package io.mateu.apptemplates.common.backend.memory;

import io.mateu.apptemplates.common.backend.ActionResult;
import io.mateu.apptemplates.common.backend.BackendException;
import io.mateu.apptemplates.common.backend.BatchResult;
import io.mateu.apptemplates.common.backend.PageResult;
import io.mateu.apptemplates.common.backend.Query;
import io.mateu.apptemplates.common.backend.ResourcePort;
import io.mateu.apptemplates.common.contract.AccessSpec;
import io.mateu.apptemplates.common.contract.ResourceSpec;
import io.mateu.apptemplates.common.security.Callers;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.temporal.Temporal;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.BiFunction;
import java.util.function.Function;
import java.util.function.UnaryOperator;

/**
 * A contract resource kept in memory, seeded with invented data: search ({@code search} fields),
 * filters ({@code filter} fields, comma lists, {@code _from}/{@code _to} ranges), sort, paging,
 * the access rules of the contract, actions, children and an audit entry for every change. What a
 * template runs on until you point it at a real backend.
 */
public class InMemoryResource<T> implements ResourcePort<T> {

  private final ResourceSpec spec;
  private final Class<T> type;
  private final AuditTrail audit;
  private final String idPrefix;
  private final AtomicInteger sequence = new AtomicInteger(100);
  private final Map<String, T> rows = new LinkedHashMap<>();
  private final Map<String, ItemAction<T>> itemActions = new LinkedHashMap<>();
  private final Map<String, Function<Map<String, Object>, ActionResult>> collectionActions =
      new LinkedHashMap<>();
  private final Map<String, Function<T, List<?>>> children = new LinkedHashMap<>();
  private UnaryOperator<T> onCreate = UnaryOperator.identity();
  private BiFunction<T, T, T> onUpdate = (before, after) -> after;

  public InMemoryResource(ResourceSpec spec, Class<T> type, AuditTrail audit, String idPrefix) {
    this.spec = spec;
    this.type = type;
    this.audit = audit;
    this.idPrefix = idPrefix;
  }

  // ── seeding and behaviour ────────────────────────────────────────────────────────────────

  @SafeVarargs
  public final InMemoryResource<T> seed(T... items) {
    for (var item : items) {
      synchronized (rows) {
        rows.put(keyOf(item), item);
      }
    }
    return this;
  }

  public InMemoryResource<T> seed(Collection<T> items) {
    items.forEach(this::put);
    return this;
  }

  /** What a create adds to the record (a generated key is set before): status, timestamps… */
  public InMemoryResource<T> onCreate(UnaryOperator<T> hook) {
    this.onCreate = hook;
    return this;
  }

  /** How an update merges into the stored record — e.g. keeping read-only fields. */
  public InMemoryResource<T> onUpdate(BiFunction<T, T, T> hook) {
    this.onUpdate = hook;
    return this;
  }

  public InMemoryResource<T> action(String name, ItemAction<T> action) {
    requireAction(name);
    itemActions.put(name, action);
    return this;
  }

  public InMemoryResource<T> collectionAction(
      String name, Function<Map<String, Object>, ActionResult> action) {
    requireAction(name);
    collectionActions.put(name, action);
    return this;
  }

  public InMemoryResource<T> child(String name, Function<T, List<?>> rowsOf) {
    if (spec.child(name).isEmpty()) {
      throw new IllegalArgumentException(spec.name() + " declares no child " + name);
    }
    children.put(name, rowsOf);
    return this;
  }

  /** The stored rows, for a template's own views (dashboards, metrics). */
  public List<T> rows() {
    synchronized (rows) {
      return List.copyOf(rows.values());
    }
  }

  /** Replaces one stored row without audit or access checks — for simulations in sample data. */
  public void put(T item) {
    synchronized (rows) {
      rows.put(keyOf(item), item);
    }
  }

  // ── the port ─────────────────────────────────────────────────────────────────────────────

  @Override
  public String name() {
    return spec.name();
  }

  @Override
  public Class<T> type() {
    return type;
  }

  public ResourceSpec spec() {
    return spec;
  }

  @Override
  public PageResult<T> list(Query query) {
    check(spec.accessFor("list"), "list " + spec.name());
    var matching = new ArrayList<T>();
    for (var row : rows()) {
      if (matchesText(row, query.q()) && matchesFilters(row, query.filters())) {
        matching.add(row);
      }
    }
    if (query.sort() != null && !query.sort().isBlank() && Records.has(type, query.sort())) {
      Comparator<T> comparator =
          Comparator.comparing(
              r -> comparable(Records.get(r, query.sort())),
              Comparator.nullsLast(Comparator.naturalOrder()));
      matching.sort(query.descending() ? comparator.reversed() : comparator);
    }
    int from = Math.min(query.page() * query.size(), matching.size());
    int to = Math.min(from + query.size(), matching.size());
    return new PageResult<>(matching.subList(from, to), matching.size());
  }

  @Override
  public Optional<T> get(String key, Map<String, String> params) {
    check(spec.accessFor("get"), "read " + spec.name());
    synchronized (rows) {
      return Optional.ofNullable(rows.get(key));
    }
  }

  @Override
  public T create(T item) {
    check(spec.accessFor("create"), "create " + spec.name());
    var key = keyOf(item);
    if (key == null || key.isBlank()) {
      do {
        key = idPrefix + sequence.incrementAndGet();
      } while (rows.containsKey(key)); // the seed may have taken the next numbers already
      item = Records.with(item, spec.key(), key);
    }
    synchronized (rows) {
      if (rows.containsKey(key)) {
        throw BackendException.conflict(spec.title() + " " + key + " already exists");
      }
      item = onCreate.apply(item);
      rows.put(key, item);
    }
    audit("create", key, "Created " + labelOf(item), List.of());
    return item;
  }

  @Override
  public T update(String key, T item, Map<String, String> params) {
    check(spec.accessFor("update"), "change " + spec.name());
    T before;
    T after;
    synchronized (rows) {
      before = rows.get(key);
      if (before == null) {
        throw BackendException.notFound(spec.title() + " " + key);
      }
      after = Records.with(onUpdate.apply(before, item), spec.key(), key);
      rows.put(key, after);
    }
    audit("update", key, "Changed " + labelOf(after), AuditTrail.diff(before, after));
    return after;
  }

  @Override
  public void delete(String key) {
    check(spec.accessFor("delete"), "delete " + spec.name());
    T removed;
    synchronized (rows) {
      removed = rows.remove(key);
    }
    if (removed == null) {
      throw BackendException.notFound(spec.title() + " " + key);
    }
    audit("delete", key, "Deleted " + labelOf(removed), List.of());
  }

  @Override
  public ActionResult act(
      String key, String action, Map<String, Object> input, Map<String, String> params) {
    var actionSpec = requireAction(action);
    if (!actionSpec.on("item")) {
      throw BackendException.badRequest(action + " does not apply to one record");
    }
    check(actionSpec.access(), actionLabel(action));
    var outcome = runItem(key, action, input);
    return new ActionResult(outcome.message(), outcome.item());
  }

  @Override
  public BatchResult actOnSelection(List<String> keys, String action, Map<String, Object> input) {
    var actionSpec = requireAction(action);
    if (!actionSpec.on("selection")) {
      throw BackendException.badRequest(action + " does not apply to a selection");
    }
    check(actionSpec.access(), actionLabel(action));
    var succeeded = new ArrayList<String>();
    var failed = new ArrayList<BatchResult.Failure>();
    for (var key : keys) {
      try {
        runItem(key, action, input);
        succeeded.add(key);
      } catch (BackendException e) {
        failed.add(new BatchResult.Failure(key, e.getMessage()));
      }
    }
    return new BatchResult(succeeded, failed, null);
  }

  @Override
  public ActionResult actOnCollection(String action, Map<String, Object> input) {
    var actionSpec = requireAction(action);
    if (!actionSpec.on("collection")) {
      throw BackendException.badRequest(action + " needs records to act on");
    }
    check(actionSpec.access(), actionLabel(action));
    var handler = collectionActions.get(action);
    if (handler == null) {
      throw new BackendException(501, "The sample backend does not run " + action);
    }
    var result = handler.apply(input == null ? Map.of() : input);
    if (actionSpec.audited()) {
      audit(action, null, result.message(), List.of());
    }
    return result;
  }

  @Override
  @SuppressWarnings("unchecked")
  public <C> PageResult<C> children(String key, String child, Class<C> childType, int page, int size) {
    check(spec.accessFor("get"), "read " + spec.name());
    var rowsOf = children.get(child);
    if (rowsOf == null) {
      throw BackendException.notFound(spec.name() + "/" + child);
    }
    var item = get(key).orElseThrow(() -> BackendException.notFound(spec.title() + " " + key));
    var all = (List<C>) rowsOf.apply(item);
    var pageSize = size <= 0 ? Query.DEFAULT_SIZE : size;
    int from = Math.min(Math.max(page, 0) * pageSize, all.size());
    int to = Math.min(from + pageSize, all.size());
    return new PageResult<>(all.subList(from, to), all.size());
  }

  // ── internals ────────────────────────────────────────────────────────────────────────────

  private ItemAction.Outcome<T> runItem(String key, String action, Map<String, Object> input) {
    var handler = itemActions.get(action);
    if (handler == null) {
      throw new BackendException(501, "The sample backend does not run " + action);
    }
    T before;
    synchronized (rows) {
      before = rows.get(key);
    }
    if (before == null) {
      throw BackendException.notFound(spec.title() + " " + key);
    }
    var outcome = handler.apply(before, input == null ? Map.of() : input);
    if (outcome.item() != null) {
      synchronized (rows) {
        rows.put(key, outcome.item());
      }
    }
    if (requireAction(action).audited()) {
      audit(
          action,
          key,
          outcome.message() != null ? outcome.message() : action + " " + labelOf(before),
          outcome.item() != null ? AuditTrail.diff(before, outcome.item()) : List.of());
    }
    return outcome;
  }

  private io.mateu.apptemplates.common.contract.ActionSpec requireAction(String name) {
    return spec.action(name)
        .orElseThrow(() -> BackendException.notFound("Action " + name + " of " + spec.name()));
  }

  private String actionLabel(String action) {
    return spec.action(action).map(a -> a.label() != null ? a.label() : action).orElse(action)
        .toLowerCase(Locale.ROOT)
        + " " + spec.name();
  }

  private void check(AccessSpec access, String what) {
    var caller = Callers.current();
    if (!AccessSpec.allows(access, caller.roles())
        || !AccessSpec.allows(spec.access(), caller.roles())) {
      if (audit != null) {
        audit.record(caller.name(), what, spec.entity(), null, "Refused: " + what, "DENIED", List.of());
      }
      throw BackendException.forbidden(what);
    }
  }

  private void audit(String action, String key, String summary, List<AuditTrail.Change> changes) {
    if (audit != null) {
      audit.record(Callers.current().name(), action, spec.entity(), key, summary, "SUCCESS", changes);
    }
  }

  private String keyOf(T item) {
    var key = Records.get(item, spec.key());
    return key == null ? null : String.valueOf(key);
  }

  private String labelOf(T item) {
    var text = String.valueOf(item);
    return text.contains("[") ? spec.entity() + " " + keyOf(item) : text;
  }

  private boolean matchesText(T row, String q) {
    if (q == null || q.isBlank()) {
      return true;
    }
    var needle = q.toLowerCase(Locale.ROOT);
    return spec.fields().entrySet().stream()
        .filter(e -> e.getValue().search() && Records.has(type, e.getKey()))
        .map(e -> Records.get(row, e.getKey()))
        .filter(Objects::nonNull)
        .anyMatch(v -> String.valueOf(v).toLowerCase(Locale.ROOT).contains(needle));
  }

  private boolean matchesFilters(T row, Map<String, String> filters) {
    for (var e : filters.entrySet()) {
      var name = e.getKey();
      var value = e.getValue();
      if (value == null || value.isBlank()) {
        continue;
      }
      if (name.endsWith("_from") || name.endsWith("_to")) {
        var field = name.substring(0, name.lastIndexOf('_'));
        if (!Records.has(type, field)) {
          continue;
        }
        var actual = comparable(Records.get(row, field));
        if (actual == null) {
          return false;
        }
        var bound = parseLike(actual, value, name.endsWith("_to"));
        @SuppressWarnings({"unchecked", "rawtypes"})
        int cmp = ((Comparable) actual).compareTo(bound);
        if (name.endsWith("_from") ? cmp < 0 : cmp > 0) {
          return false;
        }
        continue;
      }
      if (!Records.has(type, name)) {
        continue; // binding v1: an unknown filter is ignored
      }
      var wanted = List.of(value.split(","));
      var actual = Records.get(row, name);
      if (actual instanceof Collection<?> values) {
        if (values.stream().map(String::valueOf).noneMatch(wanted::contains)) {
          return false;
        }
      } else if (actual == null || !wanted.contains(String.valueOf(actual))) {
        return false;
      }
    }
    return true;
  }

  @SuppressWarnings({"unchecked", "rawtypes"})
  private static Comparable comparable(Object value) {
    if (value == null) {
      return null;
    }
    if (value instanceof Comparable c && !(value instanceof Enum<?>)) {
      return c;
    }
    return String.valueOf(value);
  }

  private static Object parseLike(Object sample, String text, boolean upper) {
    if (sample instanceof LocalDateTime) {
      return text.length() <= 10
          ? (upper ? LocalDate.parse(text).atTime(23, 59, 59) : LocalDate.parse(text).atStartOfDay())
          : LocalDateTime.parse(text);
    }
    if (sample instanceof LocalDate) {
      return LocalDate.parse(text.substring(0, Math.min(10, text.length())));
    }
    if (sample instanceof Integer) {
      return Integer.valueOf(text);
    }
    if (sample instanceof Long) {
      return Long.valueOf(text);
    }
    if (sample instanceof Double) {
      return Double.valueOf(text);
    }
    if (sample instanceof Temporal) {
      return text;
    }
    return text;
  }
}
