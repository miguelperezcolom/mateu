package io.mateu.core.infra.offline;

import static io.mateu.core.infra.reflection.read.AllFieldsProvider.getAllFields;

import io.mateu.core.application.MateuService;
import io.mateu.core.application.runaction.RunActionCommand;
import io.mateu.core.application.runaction.YamlUidlLoader;
import io.mateu.core.application.security.MateuForbiddenException;
import io.mateu.core.domain.FieldAccess;
import io.mateu.core.domain.act.ActionRunner;
import io.mateu.core.domain.out.fragmentmapper.mappers.DataMapper;
import io.mateu.core.domain.out.fragmentmapper.mappers.ServerConstraintCheck;
import io.mateu.core.infra.MateuSettings;
import io.mateu.core.infra.WireMapper;
import io.mateu.core.infra.declarative.orchestrators.crud.ClientWritableFields;
import io.mateu.core.infra.declarative.orchestrators.crud.Crud;
import io.mateu.core.infra.declarative.orchestrators.crud.CrudWriteGate;
import io.mateu.core.infra.declarative.orchestrators.crud.RecordCalls;
import io.mateu.core.infra.idempotency.IdempotencyKeys;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.dtos.UIIncrementDto;
import io.mateu.uidl.UserFacingException;
import io.mateu.uidl.data.Data;
import io.mateu.uidl.di.MateuBeanProvider;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.InstanceFactory;
import io.mateu.uidl.interfaces.MateuInstanceFactory;
import io.mateu.uidl.offline.ChangeOp;
import io.mateu.uidl.offline.PushOutcome;
import io.mateu.uidl.offline.RecordChange;
import io.mateu.uidl.offline.SyncPage;
import jakarta.inject.Named;
import jakarta.inject.Singleton;
import java.lang.reflect.Field;
import java.lang.reflect.Modifier;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.Predicate;
import lombok.extern.slf4j.Slf4j;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

/**
 * The app-level actions of offline operation (design/offline/protocol.md §2), answered in the first
 * fragment's {@code data}:
 *
 * <ul>
 *   <li>{@value OfflineActions#MANIFEST} — the datasets the caller may hold and the offline-capable
 *       routes;
 *   <li>{@value OfflineActions#PACK} {@code {route}} — what a device needs to answer that route's
 *       screens itself: the listing and the record pages as templates, the filters, the actions;
 *   <li>{@value OfflineActions#PULL} {@code {dataset, cursor, limit}} — one page of records, each
 *       as a listing row (fields the caller may not read never leave);
 *   <li>{@value OfflineActions#PUSH} {@code {dataset, change}} — one change made on a device,
 *       checked like an online save before the dataset's source applies it;
 *   <li>{@value OfflineActions#UPLOAD_TICKET} {@code {dataset, field, count}} — an upload ticket,
 *       asked at sync time, for the files a device kept for one of a dataset's {@code fileFields}.
 * </ul>
 *
 * Logs carry dataset names, keys and counts only, never values.
 */
@Slf4j
@Named
@Singleton
public class OfflineActionRunner implements ActionRunner {

  static final String MAX_PAGE_SIZE = "mateu.offline.max-page-size";
  static final int DEFAULT_LIMIT = 500;
  private static final Set<String> CAPPED = ConcurrentHashMap.newKeySet();

  @Override
  public int priority() {
    return 100;
  }

  @Override
  public boolean supports(Object instance, String actionId, HttpRequest httpRequest) {
    return OfflineActions.isOfflineAction(actionId);
  }

  @Override
  public Flux<?> run(Object instance, RunActionCommand command) {
    var httpRequest = command.httpRequest();
    var parameters = parametersOf(httpRequest);
    var manifest = manifestFor(instance, command);
    return switch (command.actionId()) {
      case OfflineActions.MANIFEST ->
          Flux.just(answer(OfflineActions.MANIFEST_KEY, manifest(manifest, httpRequest)));
      case OfflineActions.PULL ->
          Flux.just(answer(OfflineActions.PULL_KEY, pull(manifest, parameters, httpRequest)));
      case OfflineActions.PUSH ->
          Flux.just(answer(OfflineActions.PUSH_KEY, push(manifest, parameters, httpRequest)));
      case OfflineActions.UPLOAD_TICKET ->
          Flux.just(
              answer(
                  OfflineActions.UPLOAD_TICKET_KEY,
                  uploadTicket(manifest, parameters, httpRequest)));
      case OfflineActions.PACK ->
          pack(manifest, command, parameters)
              .map(pack -> answer(OfflineActions.PACK_KEY, pack))
              .flux();
      default -> Flux.empty();
    };
  }

  private static Data answer(String key, Object value) {
    var data = new LinkedHashMap<String, Object>();
    data.put(key, plain(value));
    return new Data(data);
  }

  /** The value as the wire JSON would carry it (maps, lists, strings, numbers, booleans). */
  static Object plain(Object value) {
    return WireMapper.shared().convertValue(value, Object.class);
  }

  // ---------------------------------------------------------------------------- manifest

  /** The resolved manifest of the app the request is aimed at. */
  static OfflineManifests.Resolved manifestFor(Object instance, RunActionCommand command) {
    var appClass = OfflineManifests.appClassOf(instance, command.serverSideType());
    return OfflineManifests.of(appClass, mountOf(appClass, command.baseUrl()));
  }

  /** The app's mount: its {@code @UI} route, else the base url the request came to. */
  public static String mountOf(Class<?> appClass, String baseUrl) {
    var ui = appClass == null ? null : appClass.getAnnotation(io.mateu.uidl.annotations.UI.class);
    if (ui != null) {
      return OfflineRoutes.normalise(ui.value());
    }
    return OfflineRoutes.normalise(io.mateu.core.application.MountPaths.normalize(baseUrl));
  }

  /** Whether the app has a dataset the caller may hold ({@code AppDto.offline}). */
  public static boolean anyHeldBy(String appType, String baseUrl, HttpRequest httpRequest) {
    if (!MateuBeanProvider.isInitialized()) {
      return false;
    }
    var appClass = OfflineManifests.appClassOf(null, appType);
    var resolved = OfflineManifests.of(appClass, mountOf(appClass, baseUrl));
    for (var dataset : resolved.datasets().values()) {
      if (dataset.mayBeHeldBy(httpRequest)) {
        return true;
      }
    }
    return false;
  }

  Map<String, Object> manifest(OfflineManifests.Resolved resolved, HttpRequest httpRequest) {
    var datasets = new ArrayList<Map<String, Object>>();
    var held = new java.util.HashSet<String>();
    for (var dataset : resolved.datasets().values()) {
      if (!dataset.mayBeHeldBy(httpRequest)) {
        continue;
      }
      held.add(dataset.name());
      var definition = dataset.definition();
      var entry = new LinkedHashMap<String, Object>();
      entry.put("name", dataset.name());
      entry.put("direction", OfflineManifests.wire(definition.direction()));
      entry.put("key", dataset.keyField());
      entry.put("conflicts", OfflineManifests.wire(definition.conflicts()));
      entry.put("preload", OfflineManifests.wire(definition.preload()));
      entry.put("estimatedRecords", estimate(dataset, httpRequest));
      entry.put("keepForSeconds", OfflineActions.seconds(definition.keepFor()));
      entry.put("refuseStale", definition.refuseStale());
      entry.put("keepAfterPush", definition.keepAfterPush());
      entry.put("wipeOnSignOut", definition.wipeOnSignOut());
      entry.put("maxRecords", definition.maxRecords());
      entry.put("canCreateOffline", dataset.canCreateOffline());
      entry.put("fileFields", definition.fileFields());
      entry.put("versionField", dataset.versionField());
      entry.put("schema", dataset.schema());
      if (dataset.rest() != null) {
        entry.put("rest", restOf(dataset.rest())); // only a REST dataset names it (protocol §7)
      }
      datasets.add(entry);
    }
    var routes = new ArrayList<Map<String, Object>>();
    for (var route : resolved.routes()) {
      if (held.contains(route.dataset())) {
        routes.add(Map.of("route", route.route(), "dataset", route.dataset()));
      }
    }
    var manifest = new LinkedHashMap<String, Object>();
    manifest.put("datasets", datasets);
    manifest.put("routes", routes);
    if (held.size() < resolved.datasets().size() && !isSignedIn(httpRequest)) {
      // what the device holds of the ones left out waits for its user to sign in
      manifest.put("signedOut", true);
    }
    return manifest;
  }

  /** A REST binding as the manifest carries it (protocol.md §7), or null. */
  private static Map<String, Object> restOf(io.mateu.uidl.offline.RestBinding binding) {
    if (binding == null) {
      return null;
    }
    var out = new LinkedHashMap<String, Object>();
    out.put("list", binding.list());
    out.put("record", binding.record());
    out.put("create", binding.create());
    out.put("update", binding.update());
    out.put("delete", binding.delete());
    out.put("searchable", binding.searchable());
    return out;
  }

  private static Long estimate(OfflineDatasets.Dataset dataset, HttpRequest httpRequest) {
    try {
      return dataset.source().estimate(httpRequest);
    } catch (RuntimeException e) {
      return null;
    }
  }

  // ---------------------------------------------------------------------------- pull

  /** Which records the caller of the pull in flight is sent: a {@code Predicate}. */
  static final String SENT = "mateu.offline.sent";

  private static String markOf(String cursor) {
    return cursor != null && cursor.matches("(?s)~[0-9a-f]{12}~.*") ? cursor.substring(0, 14) : "";
  }

  /** What is closed to the caller in one of the lists of a dataset. */
  private record ListClosed(Crud<?, ?, ?, ?, ?, ?> list, YamlUidlLoader.ClosedRecords closed) {}

  /**
   * The lists whose addresses say which records the caller may hold: a record goes out when one of
   * them opens it. None when the source says who holds the dataset ({@code @EyesOnly}), when no
   * list is known, or when one of them has nothing closed.
   */
  private static List<ListClosed> closedOf(
      OfflineDatasets.Dataset dataset, HttpRequest httpRequest) {
    if (dataset.saysWhoHoldsIt()) {
      return List.of();
    }
    var out = new ArrayList<ListClosed>();
    for (var list : listsOf(dataset, httpRequest)) {
      var closed = YamlUidlLoader.closedRecordsOf(list.metadataSource(), httpRequest);
      if (closed == null) {
        return List.of();
      }
      out.add(new ListClosed(list, closed));
    }
    return out;
  }

  /** The cursor of a copy with nothing in it; another caller's own starts again from it. */
  private static final String NOTHING = "~000000000000~";

  Map<String, Object> pull(
      OfflineManifests.Resolved resolved, Map<String, Object> parameters, HttpRequest httpRequest) {
    var dataset = datasetFor(resolved, parameters, httpRequest);
    if (!dataset.pulls()) {
      throw refused(OfflineActions.PULL, dataset.name(), "the dataset is not pulled (UP)");
    }
    var cursor = text(parameters.get("cursor"));
    if (!OfflineManifests.isOpenTo(dataset, httpRequest)) {
      return nothingOf(dataset, isSignedIn(httpRequest) ? NOTHING : cursor, cursor);
    }
    var limit = limitOf(parameters.get("limit"));
    var closed = closedOf(dataset, httpRequest);
    var said =
        closed.stream()
            .map(
                of ->
                    of.list().getClass().getName()
                        + "\n"
                        + String.join("\n", of.closed().addresses()))
            .collect(java.util.stream.Collectors.joining("\n"));
    // what is closed to the caller, in the cursor: when it changes, the device's copy is sent
    // again, whole
    var mark = closed.isEmpty() ? "" : "~" + OfflineDatasets.sha256(said).substring(0, 12) + "~";
    var again = !mark.equals(markOf(cursor));
    cursor =
        again || cursor == null || cursor.length() == mark.length()
            ? null
            : cursor.substring(mark.length());
    Predicate<Object> open =
        key ->
            closed.isEmpty()
                || closed.stream().anyMatch(of -> RecordCalls.mayOpen(of.list(), key, of.closed()));
    Predicate<Object> sent =
        record ->
            closed.isEmpty()
                || (record != null
                    && open.test(rowOf(record, httpRequest).get(dataset.keyField())));
    httpRequest.setAttribute(SENT, sent);
    SyncPage<Object> page = dataset.source().pull(cursor, limit, httpRequest);
    if (page == null) {
      page = SyncPage.unchanged(cursor);
    }
    var upserts = page.upserts().stream().filter(sent).toList();
    var deletedKeys = page.deletedKeys().stream().filter(open).toList();
    var more = page.more();
    var cap = Math.max(0, dataset.definition().maxRecords());
    if (upserts.size() > cap) {
      if (CAPPED.add(dataset.name())) {
        log.warn(
            "Offline dataset {}: its source answered {} records, more than its maxRecords ({}):"
                + " the rest are not sent",
            dataset.name(),
            upserts.size(),
            cap);
      }
      upserts = upserts.subList(0, cap);
      more = false;
    }
    var rows = new ArrayList<Map<String, Object>>();
    for (var record : upserts) {
      if (record != null) {
        rows.add(rowOf(record, httpRequest));
      }
    }
    var answer = new LinkedHashMap<String, Object>();
    answer.put("upserts", rows);
    answer.put("deletedKeys", deletedKeys);
    answer.put(
        "nextCursor",
        mark.isEmpty()
            ? page.nextCursor()
            : mark + (page.nextCursor() == null ? "" : page.nextCursor()));
    answer.put("more", more);
    answer.put("resetRequired", again || page.resetRequired());
    answer.put("versionField", dataset.versionField());
    log.info(
        "Offline pull of {}: {} records, {} deleted, more={}",
        dataset.name(),
        rows.size(),
        deletedKeys.size(),
        more);
    return answer;
  }

  /** A record as a listing row: the fields the caller may read, keys sorted. */
  static Map<String, Object> rowOf(Object record, HttpRequest httpRequest) {
    if (record == null) {
      return null;
    }
    if (record instanceof Map<?, ?> map) {
      var out = new TreeMap<String, Object>();
      map.forEach((k, v) -> out.put(String.valueOf(k), v));
      return out;
    }
    return new TreeMap<>(DataMapper.mapPojo(record, httpRequest));
  }

  private static int limitOf(Object value) {
    int max = (int) number(MateuSettings.get(MAX_PAGE_SIZE), 1000);
    int limit = value == null ? DEFAULT_LIMIT : (int) number(String.valueOf(value), DEFAULT_LIMIT);
    if (limit <= 0) {
      limit = DEFAULT_LIMIT;
    }
    return Math.min(limit, Math.max(1, max));
  }

  private static long number(String text, long fallback) {
    if (text == null || text.isBlank()) {
      return fallback;
    }
    try {
      return (long) Double.parseDouble(text.trim());
    } catch (NumberFormatException e) {
      return fallback;
    }
  }

  // ---------------------------------------------------------------------------- push

  /** What a device is answered for a change of a record whose address is closed to its user. */
  static final String NOT_ALLOWED = "You are not allowed to do this.";

  Map<String, Object> push(
      OfflineManifests.Resolved resolved, Map<String, Object> parameters, HttpRequest httpRequest) {
    try {
      return pushed(resolved, parameters, httpRequest);
    } catch (io.mateu.core.infra.declarative.orchestrators.crud.NotSaved refusal) {
      // the user's to solve, as a value that is not valid: sending it again would not help
      var answer = new LinkedHashMap<String, Object>();
      answer.put("result", "rejected");
      var numbers =
          refusal
                  instanceof
                  io.mateu.core.infra.declarative.orchestrators.crud.NumbersDoNotFit misfits
              ? misfits.fieldErrors()
              : Map.<String, String>of();
      // with its fields, the title: as an answer of the bean validation below
      answer.put("message", numbers.isEmpty() ? refusal.getMessage() : ServerConstraintCheck.TITLE);
      answer.put("fieldErrors", new TreeMap<String, Object>(numbers));
      return answer;
    }
  }

  @SuppressWarnings("unchecked")
  private Map<String, Object> pushed(
      OfflineManifests.Resolved resolved, Map<String, Object> parameters, HttpRequest httpRequest) {
    var dataset = datasetFor(resolved, parameters, httpRequest);
    if (!dataset.pushes()) {
      throw refused(OfflineActions.PUSH, dataset.name(), "the dataset takes no changes (DOWN)");
    }
    if (!(parameters.get("change") instanceof Map<?, ?> rawChange)) {
      throw new UserFacingException("Which change?");
    }
    var change = (Map<String, Object>) rawChange;
    var op = opOf(text(change.get("op")));
    var key = text(change.get("key"));
    if (key == null || key.isBlank()) {
      throw new UserFacingException("The change names no record.");
    }
    var type = dataset.type();
    var rest = dataset.rest();
    if (rest != null) {
      var served =
          switch (op) {
            case CREATE -> rest.create();
            case UPDATE -> rest.update();
            case DELETE -> rest.delete();
          };
      if (served == null) {
        throw refused(
            OfflineActions.PUSH,
            dataset.name(),
            "its REST binding has no " + op.name().toLowerCase() + " source");
      }
    }
    // one of its lists has to take the change
    var lists = listsOf(dataset, httpRequest);
    var taking =
        lists.stream()
            .filter(
                list ->
                    switch (op) {
                      case CREATE -> CrudWriteGate.mayCreate(list);
                      case UPDATE -> CrudWriteGate.mayEdit(list);
                      case DELETE -> CrudWriteGate.mayDelete(list);
                    })
            .toList();
    if (taking.isEmpty() && !lists.isEmpty()) {
      switch (op) {
        case CREATE -> CrudWriteGate.checkCreate(lists.get(0));
        case UPDATE -> CrudWriteGate.checkEdit(lists.get(0));
        case DELETE -> CrudWriteGate.checkDelete(lists.get(0));
      }
    }
    if (op == ChangeOp.CREATE && !dataset.canCreateOffline()) {
      throw refused(OfflineActions.PUSH, dataset.name(), "its key is not a UUID");
    }
    var creation = op == ChangeOp.CREATE;
    // the address of the record is closed to the caller: this change alone is refused, the device
    // keeps it and says so
    if (!dataset.saysWhoHoldsIt()
        && !taking.isEmpty()
        && taking.stream()
            .noneMatch(
                list ->
                    YamlUidlLoader.isListForTheCaller(list.metadataSource(), httpRequest)
                        && (creation
                            ? RecordCalls.mayCreate(list, httpRequest)
                            : RecordCalls.mayChange(
                                list, key, op == ChangeOp.UPDATE, httpRequest)))) {
      if (!isSignedIn(httpRequest)) {
        throw untilSignedIn(OfflineActions.PUSH, dataset.name());
      }
      var answer = new LinkedHashMap<String, Object>();
      answer.put("result", "rejected");
      answer.put("message", NOT_ALLOWED);
      answer.put("fieldErrors", new TreeMap<String, Object>());
      return answer;
    }
    var posted =
        change.get("record") instanceof Map<?, ?> r
            ? new LinkedHashMap<>((Map<String, Object>) r)
            : new LinkedHashMap<String, Object>();
    var changed =
        change.get("changedFields") instanceof Map<?, ?> c
            ? new LinkedHashMap<>((Map<String, Object>) c)
            : null;
    Object record = null;
    Map<String, Object> writableChanged = Map.of();
    if (op != ChangeOp.DELETE) {
      // a file field holds a stored file: never the device's own reference, which the server
      // cannot read (the device uploads it at sync time, protocol.md §6)
      var notUploaded =
          OfflineUploads.notUploaded(dataset.definition().fileFields(), posted, changed);
      if (!notUploaded.isEmpty()) {
        log.info(
            "Offline push to {} refused: key {}, {} file field(s) not uploaded",
            dataset.name(),
            key,
            notUploaded.size());
        var answer = new LinkedHashMap<String, Object>();
        answer.put("result", "rejected");
        answer.put("message", ServerConstraintCheck.TITLE);
        answer.put("fieldErrors", notUploaded);
        return answer;
      }
      if (type != null && !Map.class.isAssignableFrom(type)) {
        // what the device may send is what the caller could have written in the editor
        var writable = ClientWritableFields.clientWritable(type, posted, creation, httpRequest);
        writable.put(dataset.keyField(), key);
        writableChanged =
            changed == null || changed.isEmpty()
                ? withoutKey(writable, dataset.keyField())
                : retainOnly(
                    ClientWritableFields.clientWritable(type, changed, creation, httpRequest),
                    changed.keySet());
        // bean validation, as an online save: refused with the field errors, the source never
        // called
        var checked = new LinkedHashMap<String, Object>(posted);
        checked.put(dataset.keyField(), key);
        var candidate = MateuInstanceFactory.newInstance(type, checked, httpRequest);
        var errors = ServerConstraintCheck.fieldViolations(candidate, httpRequest, creation);
        if (!errors.isEmpty()) {
          log.info(
              "Offline push to {} refused by validation: key {}, {} field(s)",
              dataset.name(),
              key,
              errors.size());
          var answer = new LinkedHashMap<String, Object>();
          answer.put("result", "rejected");
          answer.put("message", ServerConstraintCheck.TITLE);
          answer.put("fieldErrors", errors);
          return answer;
        }
        record = MateuInstanceFactory.newInstance(type, writable, httpRequest);
      } else {
        posted.put(dataset.keyField(), key);
        record = posted;
        writableChanged = changed == null ? Map.of() : changed;
      }
    }
    var recordChange =
        new RecordChange<Object>(
            key,
            op,
            record,
            writableChanged,
            change.get("baseVersion"),
            instantOf(change.get("madeAt")),
            text(change.get("changeId")));
    // every check passed: a repeat of this change id answers the first run's result
    IdempotencyKeys.checkpoint(httpRequest);
    var outcome = dataset.source().push(recordChange, httpRequest);
    var answer = new LinkedHashMap<String, Object>();
    if (outcome instanceof PushOutcome.Accepted accepted) {
      answer.put("result", "accepted");
      answer.put("newVersion", accepted.newVersion());
      answer.put("stored", rowOf(accepted.stored(), httpRequest));
    } else if (outcome instanceof PushOutcome.Rejected rejected) {
      answer.put("result", "rejected");
      answer.put("message", rejected.message());
      answer.put("fieldErrors", new TreeMap<>(rejected.fieldErrors()));
    } else if (outcome instanceof PushOutcome.Conflict conflict) {
      answer.put("result", "conflict");
      answer.put("current", rowOf(conflict.current(), httpRequest));
      answer.put("currentVersion", conflict.currentVersion());
    } else {
      throw new IllegalStateException("The dataset " + dataset.name() + " answered no outcome");
    }
    log.info(
        "Offline push to {}: {} {} → {}",
        dataset.name(),
        op.name().toLowerCase(),
        key,
        answer.get("result"));
    return answer;
  }

  private static Map<String, Object> withoutKey(Map<String, Object> map, String key) {
    var out = new LinkedHashMap<>(map);
    out.remove(key);
    return out;
  }

  private static final Object GONE = new Object();

  private static Map<String, Object> retainOnly(Map<String, Object> map, Set<String> keys) {
    var out = new LinkedHashMap<String, Object>();
    map.forEach(
        (k, v) -> {
          if (keys.contains(k)) {
            out.put(k, v);
          }
        });
    // what is inside an object goes by the name the device gave it (address-city): the rest of the
    // object is as it is stored
    for (var key : keys) {
      if (key == null || key.indexOf('-') < 0 || out.containsKey(key)) {
        continue;
      }
      Object at = map;
      for (var step : key.split("-")) {
        at = at instanceof Map<?, ?> inside && inside.containsKey(step) ? inside.get(step) : GONE;
      }
      if (at != GONE && !keys.contains(key.substring(0, key.indexOf('-')))) {
        out.put(key, at);
      }
    }
    return out;
  }

  private static ChangeOp opOf(String op) {
    if (op == null) {
      throw new UserFacingException("The change says nothing of what it does.");
    }
    return switch (op.trim().toLowerCase()) {
      case "create" -> ChangeOp.CREATE;
      case "update" -> ChangeOp.UPDATE;
      case "delete" -> ChangeOp.DELETE;
      default -> throw new UserFacingException("Unknown change: " + op);
    };
  }

  private static Instant instantOf(Object value) {
    if (value == null) {
      return null;
    }
    try {
      return Instant.parse(String.valueOf(value));
    } catch (RuntimeException e) {
      return null;
    }
  }

  /**
   * The lists of a dataset, wherever the application shows them. One whose class is not for the
   * caller says nothing, unless none is.
   */
  static List<Crud<?, ?, ?, ?, ?, ?>> listsOf(
      OfflineDatasets.Dataset dataset, HttpRequest httpRequest) {
    var types = OfflineManifests.listsOf(dataset, httpRequest);
    var theirs =
        types.stream().filter(type -> !YamlUidlLoader.isClosedByRole(type, httpRequest)).toList();
    var out = new ArrayList<Crud<?, ?, ?, ?, ?, ?>>();
    for (var type : theirs.isEmpty() ? types : theirs) {
      out.add(listOf(type, httpRequest));
    }
    return out;
  }

  private static Crud<?, ?, ?, ?, ?, ?> listOf(Class<?> type, HttpRequest httpRequest) {
    return (Crud<?, ?, ?, ?, ?, ?>)
        MateuBeanProvider.getSingletonBean(InstanceFactory.class)
            .newInstance(type, Map.of(), httpRequest);
  }

  // ---------------------------------------------------------------------------- files

  Map<String, Object> uploadTicket(
      OfflineManifests.Resolved resolved, Map<String, Object> parameters, HttpRequest httpRequest) {
    var dataset = datasetFor(resolved, parameters, httpRequest);
    if (!dataset.pushes()) {
      throw refused(
          OfflineActions.UPLOAD_TICKET, dataset.name(), "the dataset takes no changes (DOWN)");
    }
    if (!OfflineManifests.isOpenTo(dataset, httpRequest)) {
      throw isSignedIn(httpRequest)
          ? refused(
              OfflineActions.UPLOAD_TICKET, dataset.name(), "its lists are not for the caller")
          : untilSignedIn(OfflineActions.UPLOAD_TICKET, dataset.name());
    }
    var field = text(parameters.get("field"));
    if (field == null || !dataset.definition().fileFields().contains(field)) {
      throw refused(OfflineActions.UPLOAD_TICKET, dataset.name(), "not one of its file fields");
    }
    int count = (int) number(text(parameters.get("count")), 1);
    var ticket = OfflineUploads.ticket(dataset, field, Math.max(1, count), httpRequest);
    log.info("Offline upload ticket for {}.{} ({} file(s))", dataset.name(), field, count);
    return ticket;
  }

  // ---------------------------------------------------------------------------- pack

  Mono<Map<String, Object>> pack(
      OfflineManifests.Resolved resolved,
      RunActionCommand command,
      Map<String, Object> parameters) {
    var httpRequest = command.httpRequest();
    var routeText = text(parameters.get("route"));
    var route = routeText == null ? null : resolved.route(routeText);
    if (route == null) {
      throw new UserFacingException("This screen does not work offline.");
    }
    var dataset = resolved.datasets().get(route.dataset());
    if (dataset == null
        || !dataset.mayBeHeldBy(httpRequest)
        || !OfflineManifests.isOpenTo(dataset, httpRequest)) {
      throw refused(OfflineActions.PACK, route.dataset(), "not a dataset the caller may hold");
    }
    var path = route.route();
    var base = path.endsWith("/") ? path : path + "/";
    // what the buttons of this screen say; the change itself is judged when it comes
    var lists =
        route.screen() != null && Crud.class.isAssignableFrom(route.screen())
            ? List.<Crud<?, ?, ?, ?, ?, ?>>of(listOf(route.screen(), httpRequest))
            : listsOf(dataset, httpRequest);
    var mayCreate = dataset.pushes() && dataset.canCreateOffline();
    var mayEdit = dataset.pushes();
    var mayDelete = dataset.pushes();
    var rest = dataset.rest();
    if (rest != null) {
      mayEdit = mayEdit && rest.update() != null;
      mayDelete = mayDelete && rest.delete() != null;
    }
    if (!lists.isEmpty()) {
      mayCreate = mayCreate && lists.stream().anyMatch(CrudWriteGate::mayCreate);
      mayEdit = mayEdit && lists.stream().anyMatch(CrudWriteGate::mayEdit);
      mayDelete = mayDelete && lists.stream().anyMatch(CrudWriteGate::mayDelete);
    }
    var list = load(command, path, false);
    var view = load(command, base + OfflineTemplates.TEMPLATE_ID, true);
    var edit =
        mayEdit
            ? load(command, base + OfflineTemplates.TEMPLATE_ID + "/edit", true)
            : Mono.just(NONE);
    var create = mayCreate ? load(command, base + "new", true) : Mono.just(NONE);
    var finalMayCreate = mayCreate;
    var finalMayEdit = mayEdit;
    var finalMayDelete = mayDelete;
    return Mono.zip(list, view, edit, create)
        .map(
            loads -> {
              var listAnswer = withoutRows(loads.getT1());
              var pack = new LinkedHashMap<String, Object>();
              pack.put("route", path);
              pack.put("dataset", dataset.name());
              pack.put("build", io.mateu.core.infra.versioning.AppBuild.id());
              pack.put("list", listAnswer);
              pack.put("view", valueOrNull(loads.getT2()));
              pack.put("edit", valueOrNull(loads.getT3()));
              pack.put("create", valueOrNull(loads.getT4()));
              pack.put("templateId", OfflineTemplates.TEMPLATE_ID);
              var titleField = titleFieldOf(dataset.type(), dataset.keyField(), httpRequest);
              if (titleField != null) {
                pack.put("titleField", titleField);
              }
              pack.put(
                  "searchable",
                  rest == null
                      ? searchableFields(dataset.type(), httpRequest)
                      : !rest.searchable().isEmpty() ? rest.searchable() : columnsOf(listAnswer));
              var filters = filtersOf(listAnswer);
              pack.put("filters", filters);
              pack.put(
                  "offlineActions", offlineActions(finalMayCreate, finalMayEdit, finalMayDelete));
              pack.put("indexFields", indexFields(filters));
              var lookups = new LinkedHashMap<String, Object>();
              if (dataset.type() != null) {
                OfflineManifests.lookups(dataset.type(), resolved)
                    .forEach(
                        (field, covering) -> {
                          var answering =
                              covering == null ? null : resolved.datasets().get(covering);
                          if (answering != null) {
                            var lookup = new LinkedHashMap<String, Object>();
                            lookup.put("dataset", covering);
                            lookup.put("labelField", labelFieldOf(answering));
                            lookup.put(
                                "searchable", searchableFields(answering.type(), httpRequest));
                            lookups.put(field, lookup);
                          }
                        });
              }
              pack.put("lookups", lookups);
              pack.put("fieldTypes", fieldTypesOf(dataset.type(), httpRequest));
              log.info("Offline pack of {} ({})", path, dataset.name());
              return (Map<String, Object>) pack;
            });
  }

  private static final Object NONE = new Object();

  private static Object valueOrNull(Object value) {
    return value == NONE ? null : value;
  }

  /**
   * The answer that draws {@code route}'s screen, or {@link #NONE} when it fails: a load, following
   * the crud's MEDIATOR shell to the screen it opens (what a renderer does next), at most 3 hops.
   */
  private Mono<Object> load(RunActionCommand command, String route, boolean template) {
    return load(command, route, "", null, Map.of(), template, 0);
  }

  @SuppressWarnings("unchecked")
  private Mono<Object> load(
      RunActionCommand command,
      String route,
      String consumedRoute,
      String serverSideType,
      Map<String, Object> state,
      boolean template,
      int hops) {
    var rq =
        RunActionRqDto.builder()
            .route(route)
            .consumedRoute(consumedRoute)
            .actionId("")
            .serverSideType(serverSideType)
            .componentState(state)
            .appState(command.appState())
            .build();
    var sub = SubRequest.of(command.httpRequest(), rq, template);
    try {
      var service = MateuBeanProvider.getSingletonBean(MateuService.class);
      return service
          .runAction(command.uiId(), rq, command.baseUrl(), sub)
          .collectList()
          .flatMap(
              increments -> {
                if (increments.isEmpty()) {
                  return Mono.just(NONE);
                }
                var answer = plainIncrement(increments);
                var home = mediatorHome(answer);
                if (home != null && hops < 3) {
                  return load(
                      command,
                      (String) home.get("homeRoute"),
                      (String) home.getOrDefault("homeConsumedRoute", ""),
                      (String) home.get("homeServerSideType"),
                      (Map<String, Object>) home.getOrDefault("_state", Map.of()),
                      template,
                      hops + 1);
                }
                if (hasErrors(answer)) {
                  return Mono.just(NONE);
                }
                return Mono.just(answer);
              })
          .onErrorResume(
              failure -> {
                log.info("Offline pack: no template for {} ({})", route, failure.toString());
                return Mono.just(NONE);
              });
    } catch (Throwable failure) {
      log.info("Offline pack: no template for {} ({})", route, failure.toString());
      return Mono.just(NONE);
    }
  }

  /** The MEDIATOR app metadata of an answer (a crud's own shell), with its state; else null. */
  @SuppressWarnings("unchecked")
  static Map<String, Object> mediatorHome(Object answer) {
    if (!(answer instanceof Map<?, ?> map)
        || !(map.get("fragments") instanceof List<?> fragments)) {
      return null;
    }
    for (var fragment : fragments) {
      if (!(fragment instanceof Map<?, ?> f) || !(f.get("component") instanceof Map<?, ?> c)) {
        continue;
      }
      if (!(c.get("children") instanceof List<?> children)) {
        continue;
      }
      for (var child : children) {
        if (child instanceof Map<?, ?> ch
            && ch.get("metadata") instanceof Map<?, ?> metadata
            && "App".equals(metadata.get("type"))
            && "MEDIATOR".equals(metadata.get("variant"))
            && metadata.get("homeRoute") instanceof String) {
          var home = new LinkedHashMap<String, Object>((Map<String, Object>) metadata);
          if (f.get("state") instanceof Map<?, ?> state) {
            home.put("_state", state);
          }
          return home;
        }
      }
    }
    return null;
  }

  private static boolean hasErrors(Object answer) {
    return answer instanceof Map<?, ?> map
        && map.get("messages") instanceof List<?> messages
        && messages.stream()
            .anyMatch(
                m ->
                    m instanceof Map<?, ?> mm && "error".equals(String.valueOf(mm.get("variant"))));
  }

  /** The first answer of a load (a route answers one increment; a shell may answer more). */
  private static Object plainIncrement(List<UIIncrementDto> increments) {
    return plain(increments.get(0));
  }

  /** The listing's answer without any rows it may already carry. */
  @SuppressWarnings("unchecked")
  static Object withoutRows(Object answer) {
    if (answer == NONE) {
      return null;
    }
    stripRows(answer, 0);
    return answer;
  }

  @SuppressWarnings("unchecked")
  private static void stripRows(Object node, int depth) {
    if (depth > 40) {
      return;
    }
    if (node instanceof Map<?, ?> map) {
      var m = (Map<String, Object>) map;
      if (m.get("page") instanceof Map<?, ?> page && page.containsKey("content")) {
        ((Map<String, Object>) page).put("content", List.of());
        ((Map<String, Object>) page).put("totalElements", 0);
      }
      for (var value : m.values()) {
        stripRows(value, depth + 1);
      }
    } else if (node instanceof List<?> list) {
      for (var value : list) {
        stripRows(value, depth + 1);
      }
    }
  }

  /** The listing's filter fields (the crud metadata's {@code filters}), as the wire has them. */
  @SuppressWarnings("unchecked")
  static List<Object> filtersOf(Object answer) {
    var found = new ArrayList<Object>();
    findFilters(answer, found, 0);
    return found;
  }

  @SuppressWarnings("unchecked")
  private static boolean findFilters(Object node, List<Object> found, int depth) {
    if (depth > 60) {
      return false;
    }
    if (node instanceof Map<?, ?> map) {
      if ("Crud".equals(map.get("type")) && map.get("filters") instanceof List<?> filters) {
        found.addAll(filters);
        return true;
      }
      for (var value : map.values()) {
        if (findFilters(value, found, depth + 1)) {
          return true;
        }
      }
    } else if (node instanceof List<?> list) {
      for (var value : list) {
        if (findFilters(value, found, depth + 1)) {
          return true;
        }
      }
    }
    return false;
  }

  /** The column ids of the listing's grid, in order (a YAML listing's searchable fields). */
  static List<String> columnsOf(Object answer) {
    var out = new ArrayList<String>();
    collectColumns(answer, out, 0);
    return out;
  }

  private static void collectColumns(Object node, List<String> out, int depth) {
    if (depth > 60) {
      return;
    }
    if (node instanceof Map<?, ?> map) {
      if ("GridColumn".equals(map.get("type")) && map.get("id") instanceof String id) {
        if (!out.contains(id)) {
          out.add(id);
        }
        return;
      }
      for (var value : map.values()) {
        collectColumns(value, out, depth + 1);
      }
    } else if (node instanceof List<?> list) {
      for (var value : list) {
        collectColumns(value, out, depth + 1);
      }
    }
  }

  @SuppressWarnings("unchecked")
  private static List<String> indexFields(List<Object> filters) {
    var out = new ArrayList<String>();
    for (var filter : filters) {
      if (filter instanceof Map<?, ?> map && map.get("fieldId") instanceof String id) {
        var name = id.replaceAll("_(from|to)$", "");
        if (!out.contains(name)) {
          out.add(name);
        }
      }
    }
    return out;
  }

  /** The fields the default search reads: the record's plain values the caller may read. */
  static List<String> searchableFields(Class<?> type, HttpRequest httpRequest) {
    var out = new ArrayList<String>();
    if (type == null) {
      return out;
    }
    for (Field field : getAllFields(type)) {
      if (Modifier.isStatic(field.getModifiers()) || field.isSynthetic()) {
        continue;
      }
      if (io.mateu.core.infra.reflection.MetaAnnotations.isPresent(
              field, io.mateu.uidl.annotations.EyesOnly.class)
          || !FieldAccess.mayRead(type, field, httpRequest)) {
        continue;
      }
      var t = field.getType();
      if (t == String.class
          || t.isEnum()
          || Number.class.isAssignableFrom(t)
          || (t.isPrimitive() && t != boolean.class)
          || java.time.temporal.Temporal.class.isAssignableFrom(t)) {
        out.add(field.getName());
      }
    }
    return out;
  }

  /**
   * Every field of the record type → its type in the search corpus' names ({@code string}, {@code
   * integer}, {@code integerPrimitive}, {@code number}, {@code numberPrimitive}, {@code boolean},
   * {@code booleanPrimitive}, {@code enum}, {@code date}, {@code dateTime}, {@code time}; else
   * {@code array} / {@code object}): what the device's search needs to know that a primitive's
   * {@code false}/{@code 0} filter is unset (protocol.md §3). Fields the caller may not read are
   * left out, as from the rows.
   */
  static Map<String, String> fieldTypesOf(Class<?> type, HttpRequest httpRequest) {
    var out = new LinkedHashMap<String, String>();
    if (type == null) {
      return out;
    }
    for (Field field : getAllFields(type)) {
      if (Modifier.isStatic(field.getModifiers())
          || field.isSynthetic()
          || !FieldAccess.mayRead(type, field, httpRequest)) {
        continue; // a field the caller may not read is not named either
      }
      out.put(field.getName(), corpusType(field.getType()));
    }
    return out;
  }

  static String corpusType(Class<?> t) {
    if (t == String.class || t == java.util.UUID.class || t == char.class || t == Character.class) {
      return "string";
    }
    if (t == int.class || t == long.class || t == short.class || t == byte.class) {
      return "integerPrimitive";
    }
    if (t == Integer.class
        || t == Long.class
        || t == Short.class
        || t == Byte.class
        || t == java.math.BigInteger.class) {
      return "integer";
    }
    if (t == double.class || t == float.class) {
      return "numberPrimitive";
    }
    if (t == Double.class || t == Float.class || t == java.math.BigDecimal.class) {
      return "number";
    }
    if (t == boolean.class) {
      return "booleanPrimitive";
    }
    if (t == Boolean.class) {
      return "boolean";
    }
    if (t.isEnum()) {
      return "enum";
    }
    if (t == java.time.LocalDate.class) {
      return "date";
    }
    if (t == java.time.LocalTime.class) {
      return "time";
    }
    if (java.time.temporal.Temporal.class.isAssignableFrom(t) || t == java.util.Date.class) {
      return "dateTime";
    }
    if (t.isArray() || java.util.Collection.class.isAssignableFrom(t)) {
      return "array";
    }
    return "object";
  }

  private static final String TITLE_MARKER = "\u0000mateu-title:";

  /**
   * The field a record of {@code type} is titled by online, when one field IS its title: the page
   * header of a record view says what {@code TitleSupplier.title()}, {@code Named.name()} or its
   * own {@code toString()} returns, code the device cannot run. Found by asking an instance whose
   * String fields each hold a marker which marker comes back ({@code toString() { return readings;
   * }} → {@code readings}); null when the title is anything else (a composition, a constant), and
   * the device falls back to the first of title / name / label / description.
   */
  static String titleFieldOf(Class<?> type, String keyField, HttpRequest httpRequest) {
    if (type == null) {
      return null;
    }
    try {
      var markers = new LinkedHashMap<String, Object>();
      for (Field field : getAllFields(type)) {
        if (!Modifier.isStatic(field.getModifiers())
            && field.getType() == String.class
            && !field.getName().equals(keyField)) {
          markers.put(field.getName(), TITLE_MARKER + field.getName());
        }
      }
      if (markers.isEmpty()) {
        return null;
      }
      Object instance =
          FieldAccess.asServer(
              () ->
                  MateuBeanProvider.getSingletonBean(InstanceFactory.class)
                      .newInstance(type, markers, httpRequest));
      if (instance == null) {
        return null;
      }
      String title;
      if (instance instanceof io.mateu.uidl.interfaces.TitleSupplier supplier) {
        title = supplier.title();
      } else if (instance instanceof io.mateu.uidl.interfaces.Named named) {
        title = named.name();
      } else if (instance.getClass().getMethod("toString").getDeclaringClass() != Object.class) {
        title = instance.toString();
      } else {
        return null;
      }
      if (title == null || !title.startsWith(TITLE_MARKER)) {
        return null;
      }
      var field = title.substring(TITLE_MARKER.length());
      return markers.containsKey(field) ? field : null;
    } catch (Exception | LinkageError cannotTell) {
      return null;
    }
  }

  /**
   * The field a lookup shows of a record of {@code dataset}: the first of {@code name}, {@code
   * title}, {@code label}, {@code description}, else the first String field that is not the key.
   */
  static String labelFieldOf(OfflineDatasets.Dataset dataset) {
    var type = dataset.type();
    if (type == null) {
      return dataset.keyField();
    }
    var strings = new ArrayList<String>();
    for (Field field : getAllFields(type)) {
      if (!Modifier.isStatic(field.getModifiers()) && field.getType() == String.class) {
        strings.add(field.getName());
      }
    }
    for (var preferred : List.of("name", "title", "label", "description")) {
      if (strings.contains(preferred)) {
        return preferred;
      }
    }
    for (var name : strings) {
      if (!name.equals(dataset.keyField())) {
        return name;
      }
    }
    return dataset.keyField();
  }

  private static List<String> offlineActions(boolean create, boolean edit, boolean delete) {
    var out = new ArrayList<String>(List.of("search", "view"));
    if (create) {
      out.addAll(List.of("new", "create", "cancel-new"));
    }
    if (edit) {
      out.addAll(List.of("edit", "save", "cancel-edit"));
    }
    if (delete) {
      out.add("delete");
    }
    return out;
  }

  /**
   * What a device gets of a dataset none of whose lists is for the caller: the copy goes, once; but
   * not while they are not signed in: who they are may give it back.
   */
  private static Map<String, Object> nothingOf(
      OfflineDatasets.Dataset dataset, String next, String cursor) {
    var answer = new LinkedHashMap<String, Object>();
    answer.put("upserts", List.of());
    answer.put("deletedKeys", List.of());
    answer.put("nextCursor", next);
    answer.put("more", false);
    answer.put("resetRequired", !java.util.Objects.equals(next, cursor));
    answer.put("versionField", dataset.versionField());
    return answer;
  }

  // ---------------------------------------------------------------------------- shared

  private static OfflineDatasets.Dataset datasetFor(
      OfflineManifests.Resolved resolved, Map<String, Object> parameters, HttpRequest httpRequest) {
    var name = text(parameters.get("dataset"));
    var dataset = name == null ? null : resolved.datasets().get(name);
    if (dataset == null || !dataset.mayBeHeldBy(httpRequest)) {
      if (dataset != null && !isSignedIn(httpRequest)) {
        throw untilSignedIn("offline", dataset.name());
      }
      // an unknown dataset and one the caller may not hold are answered alike
      throw refused("offline", name, "no dataset the caller may hold");
    }
    return dataset;
  }

  private static boolean isSignedIn(HttpRequest httpRequest) {
    return !io.mateu.uidl.security.CallerIdentity.anonymous()
        .equals(io.mateu.core.infra.security.IdentityResolver.resolve(httpRequest));
  }

  /** The device keeps the change as it is and asks its user to sign in. */
  private static MateuForbiddenException untilSignedIn(String action, String dataset) {
    log.info("{} of offline dataset {} waits for its user to sign in", action, dataset);
    return MateuForbiddenException.untilSignedIn(action + ": not signed in");
  }

  private static MateuForbiddenException refused(String action, String dataset, String why) {
    log.warn("Refused {} of offline dataset {}: {}", action, dataset, why);
    return new MateuForbiddenException(action + ": " + why);
  }

  @SuppressWarnings("unchecked")
  private static Map<String, Object> parametersOf(HttpRequest httpRequest) {
    var rq = httpRequest == null ? null : httpRequest.runActionRq();
    return rq != null && rq.parameters() != null ? rq.parameters() : Map.of();
  }

  static String text(Object value) {
    return value == null ? null : value.toString();
  }

  /** Forgets the one-time warnings (tests). */
  static void reset() {
    CAPPED.clear();
  }
}
