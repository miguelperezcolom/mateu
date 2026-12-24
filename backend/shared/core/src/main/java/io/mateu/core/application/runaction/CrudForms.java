package io.mateu.core.application.runaction;

import io.mateu.core.application.security.MateuForbiddenException;
import io.mateu.core.domain.out.componentmapper.EmbeddedOrchestratorFieldBuilder;
import io.mateu.core.domain.out.componentmapper.ScopeSeals;
import io.mateu.core.infra.declarative.orchestrators.RoutedPage;
import io.mateu.core.infra.declarative.orchestrators.crud.CapabilityCrud;
import io.mateu.core.infra.declarative.orchestrators.crud.ClientWritableFields;
import io.mateu.core.infra.declarative.orchestrators.crud.Crud;
import io.mateu.core.infra.declarative.orchestrators.crud.RecordCalls;
import io.mateu.core.infra.security.PageScope;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.Listing;
import io.mateu.uidl.interfaces.MateuInstanceFactory;
import java.util.Map;
import java.util.Optional;
import lombok.extern.slf4j.Slf4j;

/**
 * The form of a crud that a request for one of its loads is of. The list at the request's own
 * address, or the one its page embeds, has to open that form to the caller, for that record. What
 * the caller cannot change in it is what the store has now, never what the request says.
 *
 * <p>Which mode and which record are said by the address. Over a list (a drawer) or inside another
 * page only the state can say it: what it says is checked the same.
 */
@Slf4j
final class CrudForms {

  private enum Mode {
    CREATE,
    EDIT,
    VIEW
  }

  /**
   * @param asked what the request was bound to: the form, or null when it names the crud
   * @param stored the record as the store has it, or a new one
   */
  record Form(Crud<?, ?, ?, ?, ?, ?> crud, Mode mode, Object asked, Object stored) {

    boolean isView() {
      return mode == Mode.VIEW;
    }

    DrawnLoads.Part part(String id, RunActionCommand command) {
      return DrawnLoads.in(
              SavedForm.drawnOf(crud, mode == Mode.CREATE, stored, command), command.httpRequest())
          .part(id);
    }

    /** From here on the calls of this request are made with the record's own locked values. */
    void fix(HttpRequest httpRequest) {
      var form = asked == null ? stored : asked;
      if (mode == Mode.CREATE) {
        PageScope.notStored(form, httpRequest);
      } else {
        PageScope.ofACrud(form, httpRequest);
      }
      PageScope.ofRecord(form, () -> stored, mode == Mode.VIEW, httpRequest);
    }

    /** What the user of a new record's form wrote in it: its id too, which no edit form takes. */
    Map<String, Object> typed(RunActionCommand command) {
      return mode == Mode.CREATE
          ? ClientWritableFields.clientWritable(
              stored.getClass(), command.componentState(), true, command.httpRequest())
          : Map.of();
    }
  }

  /** What developers were told, once for each list and class. */
  private static final java.util.Set<java.util.List<Class<?>>> TOLD =
      java.util.concurrent.ConcurrentHashMap.newKeySet();

  private CrudForms() {}

  /**
   * The crud's form {@code instance} is, or is around; null when it is neither, or is a list with
   * no form open. Refuses what the caller may not open.
   */
  static Form of(Object instance, RunActionCommand command) {
    var httpRequest = command.httpRequest();
    if (instance instanceof Crud<?, ?, ?, ?, ?, ?> crud) {
      return claimed(crud, null, command);
    }
    var type = instance.getClass();
    if (type.equals(pageAt(pathOf(command), command))) {
      return null; // a page of its own, at its own address
    }
    if (isUnderAClosedList(command)) {
      throw refused(type); // whatever it is, it is not there for the caller
    }
    if (EmbeddedOrchestratorFieldBuilder.isEmbeddedRequest(httpRequest)) {
      return embedded(instance, command);
    }
    var crud = crudAt(command);
    if (crud != null && isFormOf(crud, type)) {
      return claimed(crud, instance, command);
    }
    if (YamlUidlLoader.isOfAList(type, httpRequest)) {
      if (TOLD.add(java.util.List.of(type))) {
        log.warn(
            "No part of {} is loaded away from a list that opens it: it is the form of a list, and"
                + " the request says neither the list's address nor its page's seal. A list that a"
                + " method returns has none: give it an address with @UI, or put it in a field.",
            type.getName());
      }
      throw refused(type);
    }
    if (isOfAnUntoldList(type, httpRequest)) {
      throw refused(type);
    }
    return null;
  }

  /**
   * Whether it can be the form of a list that declares its forms as Object, so that nothing says
   * which list has to open it, and no page the caller may open declares it either.
   */
  private static boolean isOfAnUntoldList(Class<?> type, HttpRequest httpRequest) {
    var lists =
        YamlUidlLoader.listsServed(httpRequest).stream()
            .filter(list -> CrudFormClasses.mayHave(list, type))
            .toList();
    if (lists.isEmpty() || YamlUidlLoader.isDeclaredInAnOpenPage(type, httpRequest)) {
      return false;
    }
    lists.stream()
        .filter(list -> TOLD.add(java.util.List.of(list, type)))
        .forEach(
            list ->
                log.warn(
                    "{} does not say the classes of its forms, so no part of {} is loaded away from"
                        + " a list that opens it. Declare them in its type arguments.",
                    list.getName(),
                    type.getName()));
    return true;
  }

  private static Form embedded(Object instance, RunActionCommand command) {
    var httpRequest = command.httpRequest();
    var type = instance.getClass();
    var guard = ScopeSeals.guardOf(httpRequest);
    var builtIn = guard == null ? java.util.Set.<Class<?>>of() : builtIn(guard, httpRequest);
    if (!YamlUidlLoader.isOfAList(type, httpRequest)
        && builtIn.stream().noneMatch(list -> CrudFormClasses.has(list, type))
        && !isOfAnUntoldList(type, httpRequest)) {
      return null;
    }
    var lists = new java.util.LinkedHashSet<>(YamlUidlLoader.openListsOf(type, httpRequest));
    java.util.stream.Stream.concat(YamlUidlLoader.listsOpen(httpRequest).stream(), builtIn.stream())
        .filter(list -> CrudFormClasses.has(list, type) || CrudFormClasses.mayHave(list, type))
        .forEach(lists::add);
    for (var list : lists) {
      try {
        var made = created(list, httpRequest);
        if (made != null && isFormOf(made, type)) {
          if (guard == null) {
            throw refused(type);
          }
          guard.requireSeal(list); // of its page, or not at all
          guard.enforce(made, list);
          return claimed(made, instance, command);
        }
      } catch (MateuForbiddenException notThatOne) {
        log.debug("{} does not open the form: {}", list.getName(), notThatOne.getMessage());
      }
    }
    throw refused(type);
  }

  /**
   * The lists that code put in a page: no page declares them, and the seal the page gave this
   * caller is what says which list it is. One that pages declare is found by those, not by a seal.
   */
  private static java.util.Set<Class<?>> builtIn(ScopeSeals.Guard guard, HttpRequest httpRequest) {
    var lists = guard.sealedLists();
    // second locks: a seal is of its user and all their roles, so whoever loses one has no seal and
    // no test can get to these
    lists.removeAll(YamlUidlLoader.listsServed(httpRequest));
    lists.removeIf(list -> !YamlUidlLoader.isListForTheCaller(list, httpRequest));
    return lists;
  }

  private static Form claimed(Crud<?, ?, ?, ?, ?, ?> crud, Object asked, RunActionCommand command) {
    var httpRequest = command.httpRequest();
    var rest = restAfter(crud, command);
    var over = rest.isEmpty(); // a drawer, or another page: only the state says which form it is
    var id = over ? saidIn(command.componentState(), crud) : recordIn(rest, command, crud);
    Mode mode;
    if ("new".equals(rest)) {
      mode = Mode.CREATE;
    } else if (!over) {
      mode = rest.endsWith("/edit") ? Mode.EDIT : Mode.VIEW;
    } else if (id != null) {
      mode = crud.canEdit() && !crud.readOnly() ? Mode.EDIT : Mode.VIEW;
    } else if (asked != null || (crud.canCreate() && RecordCalls.mayCreate(crud, httpRequest))) {
      mode = Mode.CREATE;
    } else {
      return null; // the list itself
    }
    try {
      return open(crud, mode, asked, id, httpRequest);
    } catch (NotThere notThere) {
      if (over && typesItsId(crud, id, httpRequest)) {
        return open(crud, Mode.CREATE, asked, null, httpRequest); // the id of a new one, typed
      }
      throw notThere;
    } catch (MateuForbiddenException notToEdit) {
      if (over && mode == Mode.EDIT) {
        // open to be read: by its class, or because this caller only reads it
        return open(crud, Mode.VIEW, asked, id, httpRequest);
      }
      throw notToEdit;
    }
  }

  private static Form open(
      Crud<?, ?, ?, ?, ?, ?> crud, Mode mode, Object asked, Object id, HttpRequest httpRequest) {
    var may =
        switch (mode) {
          case CREATE -> crud.canCreate() && !crud.readOnly();
          case EDIT -> crud.canEdit() && !crud.readOnly();
          case VIEW -> crud.canView();
        };
    if (!may) {
      throw refused(crud.metadataSource());
    }
    if (mode == Mode.CREATE) {
      RecordCalls.judgeCreate(crud, httpRequest);
      return formOf(crud, mode, asked, crud.creationForm(httpRequest));
    }
    Object stored;
    try {
      stored =
          mode == Mode.EDIT
              ? RecordCalls.editForm(crud, id, httpRequest)
              : RecordCalls.view(crud, id, httpRequest);
    } catch (MateuForbiddenException refused) {
      throw refused;
    } catch (java.util.NoSuchElementException | IllegalArgumentException none) {
      throw new NotThere(crud.metadataSource());
    } catch (io.mateu.uidl.UserFacingException said) {
      throw said;
    } catch (RuntimeException failed) {
      // whoever cannot say which record it is does not open it
      log.warn("{} could not say its record: {}", crud.metadataSource().getName(), failed, failed);
      throw refused(crud.metadataSource());
    }
    if (stored instanceof Optional<?> maybe) {
      stored = maybe.orElse(null);
    }
    if (stored == null) {
      throw new NotThere(crud.metadataSource());
    }
    return formOf(crud, mode, asked, stored);
  }

  /** Whether the user of a new record's form writes its id. */
  private static boolean typesItsId(Crud<?, ?, ?, ?, ?, ?> crud, Object id, HttpRequest request) {
    var name = ClientWritableFields.declaredIdOf(crud.creationFormClass());
    return crud.canCreate()
        && name != null
        && ClientWritableFields.clientWritable(
                crud.creationFormClass(), Map.of(name, id), true, request)
            .containsKey(name);
  }

  /** The record the state says; null when it says none. */
  private static Object saidIn(Map<String, Object> state, Crud<?, ?, ?, ?, ?, ?> crud) {
    if (state == null) {
      return null;
    }
    var said = state.get(crud.getIdFieldForRow());
    var id = said != null ? said : state.get(RoutedPage.RECORD_KEY);
    return id == null || String.valueOf(id).isBlank() ? null : id;
  }

  /** The record {@code rest} of the address names: 7, 7/edit, or 7/lines when the state says 7. */
  private static Object recordIn(
      String rest, RunActionCommand command, Crud<?, ?, ?, ?, ?, ?> crud) {
    var named = rest.endsWith("/edit") ? rest.substring(0, rest.length() - 5) : rest;
    var said = saidIn(command.componentState(), crud);
    if (said != null && named.startsWith(said + "/")) {
      return said;
    }
    try {
      return java.net.URLDecoder.decode(
          named.replace("+", "%2B"), java.nio.charset.StandardCharsets.UTF_8);
    } catch (IllegalArgumentException notEncoded) {
      return named;
    }
  }

  private static Class<?> classFor(Crud<?, ?, ?, ?, ?, ?> crud, Mode mode) {
    return switch (mode) {
      case CREATE -> crud.creationFormClass();
      case EDIT -> crud.editorClass();
      case VIEW -> crud.viewClass();
    };
  }

  /** Whether it may be: what it declares can be Object, and only its record says the class. */
  private static boolean isFormOf(Crud<?, ?, ?, ?, ?, ?> crud, Class<?> type) {
    return java.util.Arrays.stream(Mode.values())
        .anyMatch(mode -> classFor(crud, mode).isAssignableFrom(type));
  }

  /** The form as its list opens it, when it is the one asked for. */
  private static Form formOf(Crud<?, ?, ?, ?, ?, ?> crud, Mode mode, Object asked, Object stored) {
    if (asked != null
        && !asked.getClass().equals(stored.getClass())
        && !asked.getClass().equals(classFor(crud, mode))) {
      throw new OtherForm(asked.getClass());
    }
    return new Form(crud, mode, asked, stored);
  }

  /** What the address says after the list's own: new, 7, 7/edit; empty for the list. */
  private static String restAfter(Crud<?, ?, ?, ?, ?, ?> crud, RunActionCommand command) {
    if (EmbeddedOrchestratorFieldBuilder.isEmbeddedRequest(command.httpRequest())) {
      return "";
    }
    var path = pathOf(command);
    for (var at = path; !at.isEmpty(); at = parentOf(at)) {
      if (crud.metadataSource().equals(pageAt(at, command))) {
        return path.substring(at.length()).replaceAll("^/+", "");
      }
    }
    return "";
  }

  private static Crud<?, ?, ?, ?, ?, ?> crudAt(RunActionCommand command) {
    var page = pageOver(command);
    return page == null ? null : created(page, command.httpRequest());
  }

  private static boolean isUnderAClosedList(RunActionCommand command) {
    var page = pageOver(command);
    return page != null
        && Listing.class.isAssignableFrom(page)
        && !YamlUidlLoader.isListForTheCaller(page, command.httpRequest());
  }

  /** The page at the address, or the nearest one it is under. */
  private static Class<?> pageOver(RunActionCommand command) {
    for (var at = pathOf(command); !at.isEmpty(); at = parentOf(at)) {
      var page = pageAt(at, command);
      if (page != null) {
        return page;
      }
    }
    return null;
  }

  private static Crud<?, ?, ?, ?, ?, ?> created(Class<?> list, HttpRequest httpRequest) {
    return CapabilityCrud.bridgeIfNeeded(
                MateuInstanceFactory.newInstance(list, Map.of(), httpRequest), Map.of())
            instanceof Crud<?, ?, ?, ?, ?, ?> crud
        ? crud
        : null;
  }

  private static Class<?> pageAt(String path, RunActionCommand command) {
    return YamlUidlLoader.servedAt(path, command.httpRequest());
  }

  private static String parentOf(String path) {
    var slash = path.lastIndexOf('/');
    return slash < 0 ? "" : path.substring(0, slash);
  }

  private static String pathOf(RunActionCommand command) {
    var base = command.baseUrl() == null ? "" : command.baseUrl();
    var route = command.route() == null ? "" : command.route().split("[?#]", 2)[0];
    return (base + "/" + route).replaceAll("/{2,}", "/").replaceAll("^/|/$", "");
  }

  private static MateuForbiddenException refused(Class<?> type) {
    return new MateuForbiddenException("no form of the caller's: " + type.getName());
  }

  /** The list opens the record in that mode, in a form of another class. */
  private static final class OtherForm extends MateuForbiddenException {
    OtherForm(Class<?> asked) {
      super("not the form its list opens: " + asked.getName());
    }
  }

  /** The list finds no such record: the same answer as for one that is not the caller's. */
  private static final class NotThere extends MateuForbiddenException {
    NotThere(Class<?> list) {
      super("no such record: " + list.getName());
    }
  }
}
