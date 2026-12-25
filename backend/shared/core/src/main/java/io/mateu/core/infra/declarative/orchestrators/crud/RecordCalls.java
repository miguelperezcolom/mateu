package io.mateu.core.infra.declarative.orchestrators.crud;

import io.mateu.core.application.runaction.YamlUidlLoader;
import io.mateu.core.application.security.MateuForbiddenException;
import io.mateu.core.infra.declarative.orchestrators.RoutedPage;
import io.mateu.core.infra.declarative.orchestrators.crud.actionhandlers.CrudIdExtractor;
import io.mateu.uidl.annotations.Internal;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.Identifiable;
import java.util.Collection;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.NoSuchElementException;
import java.util.Optional;
import java.util.Set;

/**
 * Every call to what a list does with its records: opened, saved, created, deleted, restored. The
 * record goes by its address ({@link YamlUidlLoader#mayOpenRecord}), whatever the request looks
 * like. Nothing else calls those methods ({@code RecordCallsTest}).
 */
@Internal
public final class RecordCalls {

  private RecordCalls() {}

  public static Object view(Crud crud, Object id, HttpRequest httpRequest) {
    judge(crud, id, httpRequest);
    var record = crud.view(crud.toId(String.valueOf(id)), httpRequest);
    judgeFound(crud, record, false, httpRequest);
    return record;
  }

  /** The record as its form has it, to read it. */
  public static Object edit(Crud crud, Object id, HttpRequest httpRequest) {
    return edited(crud, id, false, httpRequest);
  }

  /** The record in the form it is edited in, which has an address of its own. */
  public static Object editForm(Crud crud, Object id, HttpRequest httpRequest) {
    return edited(crud, id, true, httpRequest);
  }

  private static Object edited(Crud crud, Object id, boolean edits, HttpRequest httpRequest) {
    judge(crud, id, edits, httpRequest);
    var record = crud.edit(crud.toId(String.valueOf(id)), httpRequest);
    judgeFound(crud, record, edits, httpRequest);
    return record;
  }

  /** All of them or none. */
  public static void delete(Crud crud, List<?> ids, HttpRequest httpRequest) {
    judgeAll(crud, ids, httpRequest);
    crud.deleteAllById(ids, httpRequest);
  }

  /** All of them or none. */
  public static void restore(Crud crud, List<?> ids, HttpRequest httpRequest) {
    judgeAll(crud, ids, httpRequest);
    crud.restoreDeleted(ids, httpRequest);
  }

  public static Object save(Crud crud, HttpRequest httpRequest) {
    judgeNamed(crud, true, httpRequest);
    return crud.save(httpRequest);
  }

  public static Object create(Crud crud, HttpRequest httpRequest) {
    judgeCreate(crud, httpRequest);
    judgeNamed(crud, false, httpRequest);
    return crud.create(httpRequest);
  }

  /** Refuses the caller a new record, unless they may open the address for it. */
  public static void judgeCreate(Crud crud, HttpRequest httpRequest) {
    if (!mayCreate(crud, httpRequest)) {
      throw new MateuForbiddenException(
          "creating not allowed for caller: " + crud.metadataSource().getName());
    }
  }

  public static boolean mayCreate(Crud crud, HttpRequest httpRequest) {
    return YamlUidlLoader.mayCreateIn(crud.metadataSource(), httpRequest);
  }

  /** Refuses the caller record {@code id} of the list, unless they may open its address. */
  public static void judge(Crud crud, Object id, HttpRequest httpRequest) {
    judge(crud, id, false, httpRequest);
  }

  /** {@code edits}: they have to be able to open the address it is edited at too. */
  public static void judge(Crud crud, Object id, boolean edits, HttpRequest httpRequest) {
    if (!mayOpen(crud, id, edits, httpRequest)) {
      throw new MateuForbiddenException(
          "record not allowed for caller: " + crud.metadataSource().getName());
    }
  }

  /** By the id the record says it has: a store may find record 7 under 07. */
  public static void judgeFound(Crud crud, Object record, boolean edits, HttpRequest httpRequest) {
    judge(crud, idOf(record), edits, httpRequest);
  }

  private static Object idOf(Object answered) {
    var record = answered instanceof Optional<?> maybe ? maybe.orElse(null) : answered;
    if (record == null || record.getClass().getName().startsWith("java.")) {
      return null;
    }
    return record instanceof Identifiable known
        ? known.id()
        : CrudRowIds.idOf(record, CrudAdapterHelper.getIdField(record.getClass()));
  }

  private static void judgeAll(Crud crud, List<?> ids, HttpRequest httpRequest) {
    ids.forEach(id -> judge(crud, id, httpRequest));
    if (YamlUidlLoader.closesRecordsOf(crud.metadataSource(), httpRequest)) {
      ids.forEach(id -> judgeFound(crud, found(crud, id, httpRequest), false, httpRequest));
    }
  }

  public static boolean mayOpen(Crud crud, Object id, boolean edits, HttpRequest httpRequest) {
    return id == null
        || String.valueOf(id).isBlank()
        || ((typed(crud, id) != null
                || !YamlUidlLoader.closesRecordsOf(crud.metadataSource(), httpRequest))
            && YamlUidlLoader.mayOpenRecord(
                crud.metadataSource(), String.valueOf(id), edits, httpRequest)
            && YamlUidlLoader.mayOpenRecord(
                crud.metadataSource(), textOf(crud, id), edits, httpRequest));
  }

  /** {@link #mayOpen} by the id the list's record says it has, too. */
  public static boolean mayChange(Crud crud, Object id, boolean edits, HttpRequest httpRequest) {
    return mayOpen(crud, id, edits, httpRequest)
        && (!YamlUidlLoader.closesRecordsOf(crud.metadataSource(), httpRequest)
            || mayOpen(crud, idOf(found(crud, id, httpRequest)), edits, httpRequest));
  }

  /** {@link #mayOpen} for many records, with what is closed to the caller. */
  public static boolean mayOpen(Crud crud, Object id, YamlUidlLoader.ClosedRecords closed) {
    return id != null
        && typed(crud, id) != null
        && closed.mayOpen().test(String.valueOf(typed(crud, id)));
  }

  /**
   * The id as the list reads it: null when it can't. Then nobody knows which record it is, and
   * whoever has one closed is refused.
   */
  private static Object typed(Crud crud, Object id) {
    try {
      return crud.toId(String.valueOf(id));
    } catch (RuntimeException notAnId) {
      return null;
    }
  }

  private static String textOf(Crud crud, Object id) {
    var typed = typed(crud, id);
    return String.valueOf(typed != null ? typed : id); // whoever looks for it says so
  }

  /**
   * A list that writes its own {@code save} reads the record's id from wherever it likes, so every
   * id the request names counts, unless the list says there is no such record: that one is new. An
   * {@link FilteredAutoCrud} knows which one it writes and asks right before its store.
   */
  private static void judgeNamed(Crud crud, boolean save, HttpRequest httpRequest) {
    if (crud instanceof FilteredAutoCrud) {
      return;
    }
    if (!YamlUidlLoader.closesRecordsOf(crud.metadataSource(), httpRequest)) {
      return;
    }
    for (var id : named(crud, save, httpRequest)) {
      if (typed(crud, id) == null) {
        judge(crud, id, save, httpRequest);
      }
      var record = found(crud, id, httpRequest);
      if (record != null) {
        judge(crud, id, save, httpRequest);
        judgeFound(crud, record, save, httpRequest);
      }
    }
  }

  /** The record the list has under an id: null when it has none, itself when it doesn't say. */
  private static Object found(Crud crud, Object id, HttpRequest httpRequest) {
    try {
      var key = crud.toId(String.valueOf(id));
      var record =
          crud.canView()
              ? crud.view(key, httpRequest)
              : crud.canEdit() ? crud.edit(key, httpRequest) : null;
      return record instanceof Optional<?> maybe ? maybe.orElse(null) : record;
    } catch (NumberFormatException notAnId) {
      throw new MateuForbiddenException("no id of a record: " + crud.metadataSource().getName());
    } catch (IllegalArgumentException | NoSuchElementException notThere) {
      return null;
    } catch (RuntimeException notSaid) {
      return "";
    }
  }

  private static Set<Object> named(Crud crud, boolean save, HttpRequest httpRequest) {
    var out = new LinkedHashSet<Object>();
    var rq = httpRequest.runActionRq();
    if (rq == null) {
      return out;
    }
    var form = save ? crud.editorClass() : crud.creationFormClass();
    var names = namesOf(crud, form, crud.viewClass());
    // as the list itself is going to read it
    out.add(bound(form, () -> httpRequest.getComponentState(form)));
    out.add(bound(form, () -> httpRequest.getInitiatorState(form)));
    collect(rq.componentState(), names, out);
    collect(rq.parameters(), names, out);
    if (rq.parameters() != null) {
      collect(rq.parameters().get("initiatorState"), names, out);
    }
    if (save) {
      out.add(RoutedPage.recordId(httpRequest));
      out.add(CrudIdExtractor.idFromRoute(crud, httpRequest));
    }
    out.removeIf(id -> id == null || String.valueOf(id).isBlank());
    return out;
  }

  private static Set<String> namesOf(Crud crud, Class<?>... types) {
    var names = new LinkedHashSet<String>();
    names.add(crud.getIdFieldForRow());
    for (var type : types) {
      if (type != null) {
        names.add(CrudAdapterHelper.getIdField(type));
      }
    }
    return names;
  }

  private static Object bound(Class<?> form, java.util.function.Supplier<?> state) {
    if (form == null) {
      return null;
    }
    try {
      return idOf(state.get());
    } catch (RuntimeException notBound) {
      return null; // nor can the list
    }
  }

  /**
   * Whether the list opens the record its page, or one of its forms, is of: every id the request
   * names has to be of one the caller may open. {@code known}: the page says it is of this list, so
   * the form of a new one names no record the list has.
   */
  public static boolean pageOpens(
      Crud crud, Class<?> page, Map<?, ?> state, boolean known, HttpRequest httpRequest) {
    if (!YamlUidlLoader.closesRecordsOf(crud.metadataSource(), httpRequest)) {
      return true;
    }
    var names = namesOf(crud, page);
    names.add(RoutedPage.RECORD_KEY);
    var parameters = httpRequest.runActionRq().parameters();
    var ids = new LinkedHashSet<Object>();
    collect(state, names, ids);
    collect(parameters, names, ids);
    collect(parameters == null ? null : parameters.get("initiatorState"), names, ids);
    ids.add(CrudIdExtractor.idFromRoute(crud, httpRequest));
    ids.removeIf(id -> id == null || String.valueOf(id).isBlank());
    var creates = known && page.equals(crud.creationFormClass()) && mayCreate(crud, httpRequest);
    try {
      var stored = false;
      for (var id : ids) {
        if (!creates) {
          judge(crud, id, httpRequest); // before the store is asked for it
        }
        var record = found(crud, id, httpRequest);
        if (record != null || !creates || typed(crud, id) == null) {
          stored = true;
          judge(crud, id, httpRequest);
          judgeFound(crud, record, false, httpRequest);
        }
      }
      return stored || creates;
    } catch (MateuForbiddenException refused) {
      return false;
    }
  }

  private static void collect(Object state, Collection<String> names, Set<Object> out) {
    if (state instanceof Map<?, ?> values) {
      names.stream().filter(java.util.Objects::nonNull).map(values::get).forEach(out::add);
    }
  }
}
