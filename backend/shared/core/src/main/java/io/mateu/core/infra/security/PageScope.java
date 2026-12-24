package io.mateu.core.infra.security;

import static io.mateu.core.infra.reflection.read.AllFieldsProvider.getAllFields;

import io.mateu.core.application.security.MateuForbiddenException;
import io.mateu.core.application.security.WireTypes;
import io.mateu.core.domain.out.componentmapper.EditableNow;
import io.mateu.core.domain.out.componentmapper.ScopeSeals;
import io.mateu.core.infra.reflection.MetaAnnotations;
import io.mateu.core.infra.uploads.UploadTickets;
import io.mateu.dtos.ServerSideComponentDto;
import io.mateu.dtos.UIFragmentDto;
import io.mateu.dtos.UIIncrementDto;
import io.mateu.uidl.interfaces.HttpRequest;
import java.lang.reflect.Field;
import java.lang.reflect.Modifier;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import lombok.extern.slf4j.Slf4j;

/**
 * What a page says a list it embeds is about comes from the page's address and from the server,
 * never from the request.
 *
 * <p>{@link ScopeSeals} binds a list to the page that drew it. The page itself is drawn from a
 * request too: its address ({@code /bookings/7}) and the state the browser holds, which used to win
 * over the address — so a request for {@code /bookings/7} naming another booking in its state drew
 * the page, and sealed its lists, for that other booking, while whoever checked the address had
 * seen 7. For the fields of a page that say what a list it embeds is about ({@link #feeding}), and
 * only for those, a value is taken from the first of:
 *
 * <ul>
 *   <li>the page's own seal ({@code _pageSeal}, in the state the server answered): what the server
 *       itself set, for this caller; over the address only when the page was drawn at this address;
 *   <li>the address: the path parameters of the route and what the route table fixes;
 *   <li>a field the user can edit: the request — it is what the user typed;
 *   <li>a field the user cannot edit ({@code @ReadOnly}, {@code @Hidden}, one no form draws): what
 *       the page itself says, else the query string. When neither says anything and the request
 *       claims a value, the request is refused: a list with no parent may list all.
 * </ul>
 *
 * <p>No kind of page can forget it, for it is not theirs to remember:
 *
 * <ul>
 *   <li>the rule is applied by the binder itself ({@link #bind}, behind the instance factory's
 *       {@code createInstance}), whoever calls it: a plain view, a wizard and its steps, a
 *       master-detail, an editable view, a list's own fields;
 *   <li>a list is sealed only for a page object that came through here ({@link #vouched}): bound by
 *       {@link #bind}, loaded by the application's store ({@link #fromServer}), or built by the
 *       page ({@link #built}). A page made any other way draws its lists without a seal, and they
 *       answer 403;
 *   <li>and only while the page AGREES ({@link Bound}): the page's own code may make a list about
 *       any of its fields, whatever its name, so nothing the user cannot edit and nothing the
 *       address names may hold a value of the request that neither the address, nor the page's
 *       seal, nor the page itself says.
 * </ul>
 */
@Slf4j
public final class PageScope {

  /** The state key a page's seal travels under. */
  public static final String PAGE_SEAL = "_pageSeal";

  /** The request attribute holding what the binder knows of it. */
  private static final String REQUEST = "_pageScope#request";

  /** The fields a page's YAML layout, or a business component it draws, locks for the caller. */
  public static final String LOCKED_ELSEWHERE = "_pageScope#lockedElsewhere";

  private static final String RELOAD = "This page is out of date. Reload it and try again.";

  /**
   * How many times a page is asked what can be edited of it before what still changes counts as
   * locked.
   */
  private static final int ROUNDS = 5;

  private static final Map<Class<?>, List<String>> FEEDING = new ConcurrentHashMap<>();

  private static final EditableNow.Shape SHAPE =
      new EditableNow.Shape() {
        @Override
        public boolean skips(Field f) {
          return f.getName().startsWith("_")
              || WireTypes.isFramework(f.getDeclaringClass())
              || ScopeSeals.listOf(f) != null
              || (!nests(f)
                  && (WireTypes.isFramework(f.getType())
                      || java.util.concurrent.Callable.class.isAssignableFrom(f.getType())
                      || java.util.function.Supplier.class.isAssignableFrom(f.getType())));
        }

        @Override
        public boolean isSection(Field f) {
          return nests(f);
        }

        @Override
        public boolean isFramework(Class<?> type) {
          return WireTypes.isFramework(type);
        }
      };

  /**
   * What is declared of every field of {@code type}, for this request's caller; with {@code page},
   * what its code says too.
   */
  private static Map<String, Boolean> locksOf(
      Class<?> type, Object page, boolean creating, HttpRequest httpRequest) {
    var locks = EditableNow.locks(type, page, creating, SHAPE, httpRequest);
    var elsewhere = new HashSet<String>();
    if (httpRequest != null
        && httpRequest.getAttribute(LOCKED_ELSEWHERE) instanceof java.util.Collection<?> names) {
      names.forEach(name -> elsewhere.add(String.valueOf(name)));
    }
    elsewhere.addAll(ClientLockedFields.lockedFor(type, httpRequest));
    locks.replaceAll((key, locked) -> locked || elsewhere.contains(key.split("-", 2)[0]));
    return locks;
  }

  /**
   * Every field of {@code page}, and whether the user cannot edit it: as the server's own page says
   * of one bound from the request, and as it says itself of one the server made.
   */
  private static Map<String, Boolean> locksOf(
      Request request, Object page, HttpRequest httpRequest) {
    return request.pages.stream()
        .filter(bound -> bound.page == page)
        .findFirst()
        .map(bound -> bound.rule.locks)
        .orElseGet(
            () ->
                locksOf(
                    page.getClass(),
                    page,
                    request.blank.stream().anyMatch(made -> made == page),
                    httpRequest));
  }

  /** What can be edited of a record: not the id its store gave it, on its edit form. */
  private static Map<String, Boolean> recordLocks(
      Class<?> type, Object record, boolean creating, HttpRequest httpRequest) {
    var locks = locksOf(type, record, creating, httpRequest);
    var id = io.mateu.core.domain.out.componentmapper.TechnicalId.of(type);
    if (!creating
        && id != null
        && httpRequest.getAttribute(
                io.mateu.core.domain.out.componentmapper.TechnicalId.EDITED_RECORD_CLASS)
            == type) {
      locks.computeIfPresent(id, (key, locked) -> true);
    }
    return locks;
  }

  /**
   * For the tests: what the server's page says of each field of {@code type}, in this request, and
   * whether it is a page of its own or a record's.
   */
  static Map<String, Boolean> declaredLocks(Class<?> type, HttpRequest httpRequest) {
    return isAPage(type, httpRequest)
        ? locksOf(type, pageOf(type, httpRequest), false, httpRequest)
        : recordLocks(type, null, isBlank(type, httpRequest), httpRequest);
  }

  private static Object pageOf(Class<?> type, HttpRequest httpRequest) {
    return of(httpRequest).pages.stream()
        .map(bound -> bound.page)
        .filter(page -> page.getClass() == type)
        .findFirst()
        .orElse(null);
  }

  static boolean isAPage(Class<?> type, HttpRequest httpRequest) {
    var request = of(httpRequest);
    return request != null && request.pages.stream().anyMatch(page -> page.page.getClass() == type);
  }

  private static boolean isBlank(Class<?> type, HttpRequest httpRequest) {
    var request = of(httpRequest);
    return request != null && request.blank.stream().anyMatch(made -> made.getClass() == type);
  }

  static boolean decidesByCode(Class<?> type) {
    return EditableNow.byCode(type, SHAPE);
  }

  static Set<String> unseen(Class<?> type, HttpRequest httpRequest) {
    return EditableNow.unseen(type, SHAPE, httpRequest);
  }

  /** What the list this request is of was given: by the page it is embedded in, or its address. */
  static Map<String, Object> given(HttpRequest httpRequest) {
    var request = of(httpRequest);
    return request == null ? Map.of() : request.given;
  }

  /** {@code state} without what this request's caller may not see: for a text they are shown. */
  public static Map<String, Object> seen(Map<String, Object> state, HttpRequest httpRequest) {
    var request = of(httpRequest);
    var out = new LinkedHashMap<String, Object>(state == null ? Map.of() : state);
    if (request == null) {
      return out;
    }
    var shown = new ArrayList<Object>();
    request.pages.forEach(page -> shown.add(page.page));
    shown.addAll(request.records.keySet());
    for (var page : shown) {
      unseen(page.getClass(), httpRequest).forEach(key -> lay(out, key, null));
    }
    return out;
  }

  private final Class<?> type;
  private final Map<String, Object> address;
  private final Map<String, Object> state;
  private final List<List<String>> claims = new ArrayList<>();

  private final Map<String, Object> sealed = new LinkedHashMap<>();
  private boolean here;

  /** The fields a request may not decide: those the user cannot edit, those the address names. */
  private final List<String> guarded = new ArrayList<>();

  /** Every field, and whether the user cannot edit it. */
  private final Map<String, Boolean> locks;

  /**
   * Its code decides what can be edited, the request says something, and no signature says of what
   * page.
   */
  private boolean unsigned;

  private final Set<String> fixed;
  private final boolean record;

  /** The page as its own code leaves it, built the first time it is asked for. */
  private final java.util.function.UnaryOperator<Object> silent;

  private Object[] saidAlone;
  private final HttpRequest httpRequest;

  /** What the binder knows of a request, and the page objects it vouches for. */
  private static final class Request {
    /** What the address says for each type a route was read for, and for the first of them. */
    final Map<Class<?>, Map<String, Object>> addresses = new java.util.HashMap<>();

    Map<String, Object> address = Map.of();

    /** Page objects bound here, loaded by the store, or built by a page. */
    final List<Object> known = new ArrayList<>();

    /** The lists an action answered with: the page made them about something. */
    final List<Object> answered = new ArrayList<>();

    /** The records creation forms start from: not stored yet. */
    final List<Object> blank = new ArrayList<>();

    /** Every record a crud or a listing draws, stored or not. */
    final List<Object> drawn = new ArrayList<>();

    /** Those of them rebuilt from the request. */
    final List<Object> rebuilt = new ArrayList<>();

    /** Records made of the request's state, with what the store holds of each. */
    final Map<Object, java.util.function.Supplier<Object>> records =
        new java.util.IdentityHashMap<>();

    /** What the list this request is of was given. */
    final Map<String, Object> given = new LinkedHashMap<>();

    /** Nothing of the record can be edited on the page this request is of. */
    boolean whole;

    /** The pages bound from this request's state (not records). */
    final List<Bound> pages = new ArrayList<>();

    /** Whether the query string is left out: what the page says without it. */
    boolean silent;

    /** A page built with nothing from the request: all it has is its address. */
    boolean byAddress;

    /** Whether the values of a page are being written: what they nest is part of it. */
    boolean binding;

    Map<String, Object> addressOf(Class<?> type) {
      return addresses.getOrDefault(type, address);
    }
  }

  private static Request of(HttpRequest httpRequest) {
    return httpRequest != null && httpRequest.getAttribute(REQUEST) instanceof Request request
        ? request
        : null;
  }

  /** What the address of this request says for {@code type}. */
  public static Map<String, Object> addressOf(Class<?> type, HttpRequest httpRequest) {
    var request = of(httpRequest);
    return request == null ? Map.of() : request.addressOf(type);
  }

  /** The request whose state is bound from here on. */
  public static void begin(HttpRequest httpRequest) {
    if (httpRequest != null) {
      httpRequest.setAttribute(REQUEST, new Request());
    }
  }

  /**
   * What the page's route says (its path parameters, what the route table fixes), for the instance
   * of {@code className} the request is about to create.
   */
  public static void at(String className, Map<String, Object> address, HttpRequest httpRequest) {
    var request = of(httpRequest);
    var type = className == null ? null : WireTypes.loadWithoutInit(className);
    if (request == null) {
      return;
    }
    if (request.addresses.isEmpty() && request.address.isEmpty()) {
      request.address = address;
    }
    if (type != null) {
      request.addresses.put(type, address);
    }
  }

  /**
   * {@code state} — a request's, with whatever its parameters or its rows laid over it — with every
   * field the request may not decide as the page says it. What the server does on a page's behalf
   * (a proxied call, the re-check of an action's {@code enabledWhen}) reads this, never the
   * request. {@code but}: left as they are.
   */
  public static Map<String, Object> checked(
      Map<String, Object> state, HttpRequest httpRequest, String... but) {
    var known = new LinkedHashMap<String, Object>(state == null ? Map.of() : state);
    var request = of(httpRequest);
    if (request == null) {
      return known;
    }
    var says = new LinkedHashMap<String, Object>();
    if (request.pages.isEmpty()) {
      says.putAll(request.address); // a page with no object of its own still has an address
    }
    request.pages.stream()
        .filter(page -> !isWizard(page.rule.type))
        .forEach(page -> says.putAll(page.checked(request)));
    // a wizard last: its steps were bound as pages of their own, and it is it who holds them
    request.pages.stream()
        .filter(page -> isWizard(page.rule.type))
        .forEach(
            page -> {
              var checked = page.checked(request);
              page.rule.flat().keySet().forEach(says::remove);
              says.putAll(checked);
            });
    says.putAll(request.given);
    request.records.forEach(
        (record, stored) -> {
          var original = stored.get();
          if (original == null) {
            return;
          }
          var creating = request.blank.stream().anyMatch(made -> made == record);
          recordLocks(record.getClass(), original, creating, httpRequest)
              .forEach(
                  (key, locked) -> {
                    if (locked || request.whole) {
                      says.put(key, at(original, key));
                    }
                  });
        });
    List.of(but).forEach(says::remove);
    says.forEach((key, value) -> lay(known, key, onTheWire(value)));
    return known;
  }

  /** A record the store does not have, or whose id it rejects, is gone. */
  private static Object orGone(java.util.function.Supplier<Object> stored) {
    try {
      return stored.get();
    } catch (IllegalArgumentException | java.util.NoSuchElementException gone) {
      return null;
    }
  }

  /** Whether this request is of a stored record: null when of none, else whether it is there. */
  public static Boolean recordIsThere(HttpRequest httpRequest) {
    var request = of(httpRequest);
    return request == null || request.records.isEmpty()
        ? null
        : request.records.values().stream().allMatch(stored -> stored.get() != null);
  }

  private static Object onTheWire(Object value) {
    if (value == null
        || value instanceof String
        || value instanceof Number
        || value instanceof Boolean
        || value instanceof Map
        || value instanceof java.util.Collection) {
      return value;
    }
    return value instanceof Enum<?> e ? e.name() : canonical(value);
  }

  /**
   * {@code value} as what {@code state} says of {@code key}, however the request spelled it
   * (nested, flattened with dashes or with dots).
   */
  private static void lay(Map<String, Object> state, String key, Object value) {
    state.keySet().removeIf(k -> !k.equals(key) && k.replace('.', '-').equals(key));
    int at = key.indexOf('-');
    if (at < 0) {
      state.put(key, value);
      return;
    }
    var inner = nestedState(state, key.substring(0, at));
    lay(inner, key.substring(at + 1), value);
    state.put(key.substring(0, at), inner);
  }

  /** {@code record}, made of the request's state, is a crud's: its store gave it the id it has. */
  public static void ofACrud(Object record, HttpRequest httpRequest) {
    if (record != null) {
      httpRequest.setAttribute(
          io.mateu.core.domain.out.componentmapper.TechnicalId.EDITED_RECORD_CLASS,
          record.getClass());
    }
  }

  /**
   * {@code record}, made of the request's state, is the one {@code stored} answers: what the user
   * cannot edit of it is that one's to say ({@link #checked}).
   */
  public static void ofRecord(
      Object record, java.util.function.Supplier<Object> stored, HttpRequest httpRequest) {
    ofRecord(record, stored, false, httpRequest);
  }

  /**
   * The same; {@code whole}: on a page that edits nothing, where every field is the stored one's to
   * say. It is loaded once, and only when something asks.
   */
  public static void ofRecord(
      Object record,
      java.util.function.Supplier<Object> stored,
      boolean whole,
      HttpRequest httpRequest) {
    var request = of(httpRequest);
    if (request != null && record != null) {
      request.whole = whole;
      var once = new Object[2];
      request.records.put(
          record,
          () -> {
            if (once[1] == null) {
              once[1] = true;
              once[0] = orGone(stored);
            }
            return once[0];
          });
    }
  }

  /**
   * {@code made}, which the application's store loaded: the lists it embeds may be sealed for what
   * it says. Never for an object filled from the request.
   */
  public static <T> T fromServer(T made, HttpRequest httpRequest) {
    var request = of(httpRequest);
    if (request != null && made != null) {
      request.known.add(made);
    }
    return made;
  }

  /**
   * {@code made}, the record a creation form starts from: the server's own, and not stored yet — a
   * list it embeds has no parent, so it is empty and its store is never asked ({@link #noParent}).
   */
  public static <T> T notStored(T made, HttpRequest httpRequest) {
    var request = of(httpRequest);
    if (request != null && made != null) {
      request.blank.add(made);
    }
    return drawnRecord(made, httpRequest);
  }

  /**
   * {@code answer}, what the application's own action answered from its page ({@link #built}); a
   * list among it is one the page shows ({@link #seal}).
   */
  public static void answered(Object answer, HttpRequest httpRequest) {
    var request = of(httpRequest);
    if (request != null && answer != null && ScopeSeals.isList(answer.getClass())) {
      request.answered.add(answer);
    } else if (answer instanceof java.util.Collection<?> many) {
      many.forEach(one -> answered(one, httpRequest));
    }
    built(answer, httpRequest);
  }

  /**
   * {@code answer}, which a page's own code built (an EmbeddedView, what an action returned):
   * vouched for as its page is. A component of the framework is no page: what it embeds is checked
   * where it is drawn.
   */
  public static void built(Object answer, HttpRequest httpRequest) {
    if (answer instanceof java.util.Collection<?> many) {
      many.forEach(one -> built(one, httpRequest));
    } else if (answer != null && isApplications(answer.getClass())) {
      fromServer(answer, httpRequest);
    }
  }

  private static boolean isApplications(Class<?> type) {
    return !type.isArray()
        && !type.isPrimitive()
        && !type.isEnum()
        && !WireTypes.isDeniedPackage(type.getName())
        && !WireTypes.isFramework(type);
  }

  /**
   * Whether what {@code host} says may be sealed: it, or the page object that holds it, came
   * through here, and the pages of this request agree. Outside a request there is nobody to
   * distrust.
   */
  public static boolean vouched(Object host, HttpRequest httpRequest) {
    var request = of(httpRequest);
    if (request == null || host == null || host instanceof Class) {
      return true;
    }
    if (request.known.stream().noneMatch(root -> holds(root, host))) {
      LOG.warn("Not sealing what {} embeds: it was not bound by PageScope", host.getClass());
      return false;
    }
    if (request.pages.stream().anyMatch(page -> page.disagrees(request))) {
      LOG.warn("Not sealing what {} embeds: only the request says it", host.getClass());
      return false;
    }
    return true;
  }

  private static final org.slf4j.Logger LOG = org.slf4j.LoggerFactory.getLogger(PageScope.class);

  private static boolean holds(Object root, Object wanted) {
    return holds(
        root,
        wanted,
        java.util.Collections.newSetFromMap(new java.util.IdentityHashMap<Object, Boolean>()));
  }

  private static boolean holds(Object root, Object wanted, Set<Object> seen) {
    if (root == wanted) {
      return true;
    }
    if (root == null || !isApplications(root.getClass()) || !seen.add(root)) {
      return false;
    }
    for (var f : getAllFields(root.getClass())) {
      if (!Modifier.isStatic(f.getModifiers())
          && !f.getType().isPrimitive()
          && holds(read(f, root), wanted, seen)) {
        return true;
      }
    }
    return false;
  }

  private static Object read(Field f, Object of) {
    try {
      f.setAccessible(true);
      return f.get(of);
    } catch (IllegalAccessException | RuntimeException unreadable) {
      return null;
    }
  }

  /**
   * {@code made}, rebuilt from the request, is the record its action runs on: what the action
   * builds is about it. Not vouched for: that is the binder's to say.
   */
  public static void onScreen(Object made, boolean unsaved, HttpRequest httpRequest) {
    var request = of(httpRequest);
    if (request != null && made != null) {
      request.drawn.add(made);
      request.rebuilt.add(made);
      if (unsaved) {
        request.blank.add(made);
      }
    }
  }

  /** {@code made}, a record the framework draws: whoever its lists are of, it says it. */
  public static <T> T drawnRecord(T made, HttpRequest httpRequest) {
    var request = of(httpRequest);
    if (request != null && made != null) {
      request.drawn.add(made);
    }
    return fromServer(made, httpRequest);
  }

  /** The record {@code load} answers, drawn; one the store does not have is not found. */
  public static <T> T found(java.util.function.Supplier<T> load, HttpRequest httpRequest) {
    var made = load.get();
    if (made == null) {
      throw new java.util.NoSuchElementException();
    }
    return drawnRecord(made, httpRequest);
  }

  /** A list has no parent: its record is not stored yet. */
  public static final String NOT_STORED = "new";

  /** A list has no parent: its page gives it one, and it is empty. */
  public static final String NO_PARENT = "none";

  /** Where a list's field comes from, and whether a {@code context} names it. */
  private record Given(Field from, boolean explicit) {}

  /**
   * Why the list {@code island} that {@code host} embeds has no parent: it is empty then, and its
   * store is never asked. {@code host} is the list itself when a page's own code built it. Null for
   * a list that has one, for one its page gives none (a list of its own), and for one whose parent
   * the user can still choose.
   */
  public static String noParent(
      Object host,
      Class<?> island,
      Set<String> names,
      Map<String, Object> scope,
      HttpRequest httpRequest) {
    var request = of(httpRequest);
    if (request == null || host == null || host instanceof Class) {
      return null;
    }
    if (ofNoStoredRecord(host, scope.values(), httpRequest)) {
      return NOT_STORED;
    }
    // what is on screen: the page of this request, else the record it is of
    var page =
        !island.isInstance(host)
            ? host
            : !request.pages.isEmpty()
                ? request.pages.get(request.pages.size() - 1).page
                : request.drawn.isEmpty() ? null : request.drawn.get(request.drawn.size() - 1);
    if (page == null) {
      return null;
    }
    var type = page.getClass();
    var given = new LinkedHashMap<String, Given>();
    io.mateu.uidl.annotations.Subresource sub = null;
    for (var f : getAllFields(type)) {
      if (Modifier.isStatic(f.getModifiers()) || ScopeSeals.listOf(f) != null) {
        if (sub == null && ScopeSeals.listOf(f) == island) {
          sub = MetaAnnotations.find(f, io.mateu.uidl.annotations.Subresource.class);
        }
      } else if (names.contains(f.getName())) {
        given.put(f.getName(), new Given(f, false));
      }
    }
    for (var pair : sub == null ? new String[0] : sub.context()) {
      var parts = pair.split("=", 2);
      var source = parts[parts.length - 1].trim();
      for (var f : getAllFields(type)) {
        if (f.getName().equals(source)) {
          given.put(parts[0].trim(), new Given(f, true));
        }
      }
    }
    // a context names the parents: what else the page says under a name of the list's is a filter,
    // not one
    var declared = given.values().stream().anyMatch(Given::explicit);
    if (declared) {
      given.values().removeIf(g -> !g.explicit());
    }
    var address = request.addressOf(type);
    var ofRecord = request.drawn.stream().anyMatch(made -> holds(made, page));
    var unstored = request.blank.stream().anyMatch(made -> holds(made, page));
    // a number nobody set is its type's default: a real one when the address or the store gave it
    java.util.function.Predicate<String> empty =
        target -> {
          var text = canonical(scope.get(target));
          var from = given.get(target);
          return text.isEmpty()
              || (from != null
                  && from.from().getType().isPrimitive()
                  && "0".equals(text)
                  && !address.containsKey(from.from().getName())
                  && !(ofRecord && !unstored));
        };
    if (sub == null || island.isInstance(host)) {
      // a list the page's code builds has no context to say which field its parent goes in
      var onScreen = fixedOnScreen(request, page, address, ofRecord, httpRequest);
      if (names.stream().anyMatch(n -> onScreen.contains(canonical(scope.get(n))))) {
        return null; // it was handed what is on screen
      }
      // ...and what the page says under the same name, and the list does not, was not handed over
      given
          .entrySet()
          .removeIf(
              g ->
                  empty.test(g.getKey())
                      && !NO_VALUE.contains(canonical(read(g.getValue().from(), page))));
    }
    var locks = locksOf(request, page, httpRequest);
    var counting = new ArrayList<String>();
    given.forEach(
        (target, from) -> {
          if (ofRecord
              || address.containsKey(from.from().getName())
              || locks.getOrDefault(from.from().getName(), false)) {
            counting.add(target);
          }
        });
    // a record not stored yet has nothing to give what a context names, even when another field
    // says something
    if (unstored && counting.stream().anyMatch(t -> given.get(t).explicit() && empty.test(t))) {
      return NOT_STORED;
    }
    var all = new HashSet<>(given.keySet());
    if (!declared) {
      address.keySet().stream().filter(names::contains).forEach(all::add);
    }
    return !counting.isEmpty() && all.stream().allMatch(empty) ? NO_PARENT : null;
  }

  /** What names nobody, as text. */
  private static final Set<String> NO_VALUE = Set.of("", "0", "false");

  /**
   * What is on screen and the user cannot have typed, as text: what the address says, what the page
   * says of the fields they cannot edit, the record as the store has it.
   */
  private static Set<String> fixedOnScreen(
      Request request,
      Object page,
      Map<String, Object> address,
      boolean ofRecord,
      HttpRequest httpRequest) {
    var isRebuilt = request.rebuilt.stream().anyMatch(made -> made == page);
    var kept = request.records.get(page);
    var asStored = ofRecord && (kept != null || !isRebuilt);
    var from = asStored && kept != null ? kept.get() : page;
    var values = new HashSet<String>();
    address.values().forEach(value -> values.add(canonical(value)));
    if (from != null) {
      locksOf(request, from, httpRequest)
          .forEach(
              (key, locked) -> {
                if (asStored || locked) {
                  values.add(canonical(at(from, key)));
                }
              });
    }
    values.removeAll(NO_VALUE);
    return values;
  }

  /**
   * Whether the list {@code host} embeds is about a record that is not stored yet: a creation
   * form's, when nothing says whose list it is, or only the id the form was just given does.
   */
  private static boolean ofNoStoredRecord(
      Object host, java.util.Collection<?> said, HttpRequest httpRequest) {
    var request = of(httpRequest);
    var record =
        request == null || host == null
            ? null
            : request.blank.stream().filter(made -> holds(made, host)).findFirst().orElse(null);
    if (record == null) {
      return false;
    }
    var given = new HashSet<String>();
    for (var f : getAllFields(record.getClass())) {
      if ("id".equals(f.getName())
          || MetaAnnotations.isPresent(f, io.mateu.uidl.annotations.PrimaryKey.class)
          || MetaAnnotations.isPresent(f, io.mateu.uidl.annotations.GeneratedValue.class)) {
        var value = read(f, record);
        if (says(value)) {
          given.add(canonical(value));
        }
      }
    }
    var parents = said.stream().filter(PageScope::says).map(PageScope::canonical).toList();
    return parents.isEmpty() || parents.stream().anyMatch(given::contains);
  }

  /** How the binder reads a state (its flattened keys nested), and makes an object of it. */
  public record Writer(
      java.util.function.UnaryOperator<Map<String, Object>> read,
      java.util.function.Function<Map<String, Object>, Object> values,
      java.util.function.BiFunction<Object, HttpRequest, Object> hooks) {}

  /** An object of {@code type} made of the request's {@code state}: the ONE way in for a page. */
  public static Object bind(
      Class<?> type, Map<String, Object> state, HttpRequest httpRequest, Writer writer) {
    var request = of(httpRequest);
    if (request == null || request.binding) {
      return writer.hooks().apply(writer.values().apply(writer.read().apply(state)), httpRequest);
    }
    var fixed = ScopeSeals.fixedNames(type, httpRequest);
    if (ScopeSeals.isList(type)) {
      // a list's OWN fields: what its page sealed, else what the address names, else the state
      var own = new LinkedHashMap<>(state);
      var address = request.addressOf(type);
      ScopeSeals.simpleOwnFields(type).stream()
          .filter(n -> !fixed.contains(n) && address.get(n) != null)
          .forEach(n -> own.put(n, address.get(n)));
      ScopeSeals.simpleOwnFields(type).stream()
          .filter(n -> (fixed.contains(n) || address.get(n) != null) && own.get(n) != null)
          .forEach(n -> request.given.put(n, own.get(n)));
      var list = made(request, writer, writer.read().apply(own));
      withServers(list, request.given, request, writer, httpRequest);
      request.known.add(list);
      return writer.hooks().apply(list, httpRequest);
    }
    var page =
        new PageScope(
            type,
            state,
            request.addressOf(type),
            false,
            fixed,
            httpRequest,
            made -> silentPage(type, state, fixed, httpRequest, request, writer, made),
            says -> serversPage(type, says, httpRequest, request, writer));
    var read = writer.read().apply(page.state);
    var instance = made(request, writer, read);
    var servers = new LinkedHashMap<String, Object>(page.address);
    if (!draws(httpRequest)) {
      // anybody writes an address: it says what is shown, and what a list of the page is about
      servers.keySet().retainAll(whatListsAreAbout(type));
    }
    servers.putAll(page.sealed);
    servers
        .entrySet()
        .removeIf(
            one ->
                !java.util.Objects.equals(
                    canonical(sealedForm(page.state.get(one.getKey()))),
                    canonical(sealedForm(one.getValue()))));
    withServers(instance, servers, request, writer, httpRequest);
    // as bound: what the page's code does with it from here on is its own
    request.pages.add(new Bound(instance, page, read, writer));
    request.known.add(instance);
    var hydrated = writer.hooks().apply(instance, httpRequest);
    page.check(hydrated);
    return hydrated;
  }

  /**
   * The page as its own code leaves it when neither the request nor its query string says anything
   * (and as far as its code gets: one opened by a link may not load without it). {@code made}: run
   * what fills a page after its hooks on this one.
   */
  private static Object silentPage(
      Class<?> type,
      Map<String, Object> state,
      Set<String> fixed,
      HttpRequest httpRequest,
      Request request,
      Writer writer,
      Object before) {
    var alone = new Request();
    alone.silent = true;
    alone.byAddress = true;
    alone.address = request.address;
    alone.addresses.putAll(request.addresses);
    var made = new Object[] {before};
    httpRequest.setAttribute(REQUEST, alone);
    try {
      var quiet =
          io.mateu.core.domain.RequestOverride.withRunActionRq(
              httpRequest,
              io.mateu.core.domain.RequestOverride.copy(
                  httpRequest.runActionRq(), new LinkedHashMap<>(), new LinkedHashMap<>()));
      if (before != null) {
        if (before
            instanceof
            io.mateu.core.infra.declarative.orchestrators.masterdetail.MasterDetailView parts) {
          parts.loadParts(quiet);
        } else if (before instanceof io.mateu.uidl.interfaces.ComponentTreeSupplier tree) {
          tree.component(quiet);
        }
        return before;
      }
      var given = new LinkedHashMap<String, Object>();
      fixed.forEach(
          n -> {
            if (state.get(n) != null) {
              given.put(n, state.get(n));
            }
          });
      return bind(
          type,
          given,
          quiet,
          new Writer(
              writer.read(),
              values -> {
                made[0] = writer.values().apply(values);
                return made[0];
              },
              writer.hooks()));
    } catch (RuntimeException | LinkageError untilThen) {
      return made[0]; // what it says until then is what it says
    } finally {
      httpRequest.setAttribute(REQUEST, request);
    }
  }

  /** A page as the server builds it when it says something itself, and what can be edited of it. */
  private static Map<String, Boolean> serversPage(
      Class<?> type,
      Map<String, Object> says,
      HttpRequest httpRequest,
      Request request,
      Writer writer) {
    var alone = new Request();
    alone.silent = true;
    alone.byAddress = true;
    alone.address = request.address;
    alone.addresses.putAll(request.addresses);
    httpRequest.setAttribute(REQUEST, alone);
    try {
      var state = new LinkedHashMap<String, Object>();
      says.forEach((key, value) -> lay(state, key, value));
      var quiet =
          io.mateu.core.domain.RequestOverride.withRunActionRq(
              httpRequest,
              io.mateu.core.domain.RequestOverride.copy(
                  httpRequest.runActionRq(), new LinkedHashMap<>(), new LinkedHashMap<>()));
      // what the server said itself is not the caller's to be refused
      var made =
          io.mateu.core.domain.FieldAccess.asServer(
              () -> made(alone, writer, writer.read().apply(state)));
      made = writer.hooks().apply(made, quiet);
      return locksOf(type, made, false, quiet);
    } catch (RuntimeException | LinkageError unknown) {
      log.warn(
          "{} could not be built to ask what can be edited of it: {}",
          type.getName(),
          unknown.toString());
      return Map.of(); // whoever cannot say does not unlock
    } finally {
      httpRequest.setAttribute(REQUEST, request);
    }
  }

  /** Whether the request only opens the page: no action of it runs. */
  private static boolean draws(HttpRequest httpRequest) {
    var rq = httpRequest == null ? null : httpRequest.runActionRq();
    return rq == null || NotAnAction.is(rq.actionId());
  }

  /** The fields the files of the page keep its caller from writing. */
  private static java.util.Collection<String> lockedElsewhere(HttpRequest httpRequest) {
    return httpRequest != null
            && httpRequest.getAttribute(LOCKED_ELSEWHERE) instanceof java.util.Collection<?> names
        ? names.stream().map(String::valueOf).toList()
        : List.of();
  }

  /**
   * The fields of {@code type} a file locks for the caller that do not take what the address says.
   * The path may still say one the class gives no value to: when the page is only opened, any of
   * them (it is what it is shown for); when an action runs, the ones its lists are about. What the
   * query string says of them never counts.
   */
  public static Set<String> notFromTheAddress(
      Class<?> type, Set<String> path, HttpRequest httpRequest) {
    if (type == null || httpRequest == null) {
      return Set.of();
    }
    // by the files of the classes it extends too
    var names =
        new HashSet<>(io.mateu.core.domain.FieldAccess.lockedByTheFilesOf(type, httpRequest));
    if (names.stream().noneMatch(path::contains)) {
      return names;
    }
    var about = draws(httpRequest) ? path : whatListsAreAbout(type);
    var made = freshOf(type);
    names.removeIf(
        name -> path.contains(name) && about.contains(name) && !saysSomething(made, name));
    return names;
  }

  private static Object freshOf(Class<?> type) {
    try {
      var constructor = type.getDeclaredConstructor();
      constructor.setAccessible(true);
      return constructor.newInstance();
    } catch (ReflectiveOperationException | RuntimeException | LinkageError unknown) {
      return null; // its values are the ones the request brings
    }
  }

  /** Whether the class itself gives the field a value: nothing, an empty text or a zero is none. */
  private static boolean saysSomething(Object made, String name) {
    var value = made == null ? null : valueOf(made, name);
    return value != null
        && !"".equals(value)
        && !(value instanceof Number number && number.doubleValue() == 0);
  }

  private static Set<String> whatListsAreAbout(Class<?> page) {
    var names = new HashSet<String>();
    for (var field : getAllFields(page)) {
      var list = ScopeSeals.listOf(field);
      if (list != null) {
        names.addAll(ScopeSeals.sourcesOf(field, list));
      }
    }
    return names;
  }

  /**
   * What the SERVER says of {@code instance} (its page's seal, the address), where a YAML file
   * locks the field for the caller: that is for what they send, and it was left out with it.
   */
  private static void withServers(
      Object instance,
      Map<String, Object> says,
      Request request,
      Writer writer,
      HttpRequest httpRequest) {
    if (instance == null || says.isEmpty()) {
      return;
    }
    for (var field : getAllFields(instance.getClass())) {
      var value = says.get(field.getName());
      if (value == null
          || !io.mateu.core.domain.FieldAccess.mayWrite(field, httpRequest)
          || io.mateu.core.domain.FieldAccess.mayWrite(instance, field, httpRequest)) {
        continue;
      }
      try {
        var alone =
            io.mateu.core.domain.FieldAccess.asServer(
                () -> made(request, writer, new LinkedHashMap<>(Map.of(field.getName(), value))));
        io.mateu.core.infra.reflection.write.ValueWriter.setValue(
            field, instance, io.mateu.core.domain.FieldAccess.valueIn(field, alone));
      } catch (Exception e) {
        log.warn(
            "Could not keep what the page says of {}.{}: {}",
            instance.getClass().getName(),
            field.getName(),
            e.toString());
      }
    }
  }

  private static Object made(Request request, Writer writer, Map<String, Object> state) {
    request.binding = true;
    try {
      return writer.values().apply(state);
    } finally {
      request.binding = false;
    }
  }

  /**
   * {@code state} as a record, a row or a form's object may be made of it: not the page at the
   * address, whose parameters are not its own; what the user cannot edit of what its lists are
   * about is not the request's to say.
   */
  public static Map<String, Object> recordState(
      Class<?> type, Map<String, Object> state, HttpRequest httpRequest) {
    return of(httpRequest) == null
        ? state
        : new PageScope(
                type, state, Map.of(), true, Set.of(), httpRequest, made -> null, says -> Map.of())
            .state;
  }

  /** A page bound from the request, and what of it only the request says. */
  private static final class Bound {
    private record Loose(String key, String held, boolean addressed) {}

    final Object page;
    final PageScope rule;
    private final Writer writer;
    private final Map<String, Object> read;
    private final List<Loose> loose = new ArrayList<>();
    private Boolean doubt;

    /**
     * What a wizard holds of its steps as it is bound: the step it is on is made again from the
     * request's flat values, and is then no longer the wizard's to say.
     */
    private final Map<String, Object> bound = new LinkedHashMap<>();

    Bound(Object page, PageScope rule, Map<String, Object> read, Writer writer) {
      this.page = page;
      this.rule = rule;
      this.read = read;
      this.writer = writer;
      for (var key : rule.guarded) {
        if (isWizard(rule.type)) {
          bound.put(key, at(page, key));
        }
        // whatever the request says of it counts, even nothing — unless it says just what the
        // server or the address does
        if (mentions(read, key)) {
          var held = canonical(at(page, key));
          if (!rule.confirmed(key, valueAt(read, key), held)) {
            loose.add(new Loose(key, held, rule.address.containsKey(key)));
          }
        }
      }
    }

    /**
     * What the page says of each field a request may not decide: what the request does when it says
     * just what the server or the address did, else the address, the page's seal, or the page
     * itself.
     */
    Map<String, Object> checked(Request request) {
      if (rule.unsigned) {
        throw new io.mateu.uidl.UserFacingException(RELOAD);
      }
      var says = new LinkedHashMap<String, Object>();
      Object fresh = null;
      for (var key : rule.guarded) {
        Object value;
        var said = valueAt(read, key);
        if ("".equals(said) && !rule.sealed.containsKey(key)) {
          said = null; // emptied says nothing, unless the page itself was signed so
        }
        var held = bound.containsKey(key) ? bound.get(key) : at(page, key);
        if (said != null
            && loose.stream().noneMatch(l -> l.key().equals(key))
            && (canonical(said).equals(canonical(held))
                || rule.confirmed(key, said, canonical(held)))) {
          value = said;
          // ...and what the page's code made of a request that says what the page does not is not
          // the page's
        } else if (rule.address.containsKey(key)) {
          value = rule.address.get(key);
        } else if (rule.sealed.containsKey(key)) {
          var own = rule.sealed.get(key);
          value = String.valueOf(own).startsWith(DIGEST) ? null : own;
        } else if (loose.isEmpty()) {
          value = held;
        } else {
          fresh = fresh == null ? fresh(request) : fresh;
          if (fresh == null) {
            throw new io.mateu.uidl.UserFacingException(RELOAD);
          }
          value = at(fresh, key);
        }
        says.put(key, value);
      }
      if (isWizard(rule.type)) {
        rule.flat()
            .forEach(
                (key, field) -> {
                  says.remove(key);
                  if (rule.address.containsKey(key)) {
                    says.put(key, rule.address.get(key));
                  } else if (field.locked()) {
                    says.put(key, says.get(field.key()));
                  }
                });
        says.put(POSITION, Integer.valueOf(rule.position()));
      }
      return says;
    }

    /** Whether some field of it holds what only the request says. */
    boolean disagrees(Request request) {
      if (doubt == null) {
        doubt = false; // while it is found out: a page built anew embeds what it embeds
        doubt = find(request);
      }
      return doubt;
    }

    private boolean find(Request request) {
      if (loose.isEmpty()) {
        return false;
      }
      if (loose.stream().anyMatch(Loose::addressed)) {
        return true; // the address says another
      }
      var fresh = fresh(request);
      return fresh == null
          || loose.stream().anyMatch(l -> !l.held().equals(canonical(at(fresh, l.key()))));
    }

    /** The page as it is at this address when the request says nothing. */
    private Object fresh(Request request) {
      var alone = new Request();
      alone.byAddress = true;
      alone.address = request.address;
      alone.addresses.putAll(request.addresses);
      var httpRequest = rule.httpRequest;
      httpRequest.setAttribute(REQUEST, alone);
      try {
        var silent =
            io.mateu.core.domain.RequestOverride.withRunActionRq(
                httpRequest,
                io.mateu.core.domain.RequestOverride.copy(
                    httpRequest.runActionRq(), new LinkedHashMap<>(), new LinkedHashMap<>()));
        var given = new LinkedHashMap<String, Object>();
        rule.fixed.forEach(
            n -> {
              if (rule.state.get(n) != null) {
                given.put(n, rule.state.get(n));
              }
            });
        return bind(rule.type, given, silent, writer);
      } catch (RuntimeException | LinkageError cannotSay) {
        return null; // a page that cannot say vouches for nothing
      } finally {
        httpRequest.setAttribute(REQUEST, request);
      }
    }
  }

  /** Whether a (nested) state says anything of the field a dash path names, even null. */
  private static boolean mentions(Map<String, Object> state, String key) {
    var path = key.split("-");
    Object level = state;
    for (var step : path) {
      if (!(level instanceof Map<?, ?> map)) {
        return true; // the section itself was replaced
      }
      if (!map.containsKey(step)) {
        return false;
      }
      level = map.get(step);
    }
    return true;
  }

  private static Object valueAt(Map<String, Object> state, String key) {
    Object level = state;
    for (var step : key.split("-")) {
      level = level instanceof Map<?, ?> map ? map.get(step) : null;
    }
    return level;
  }

  /** The value of the field a dash path names ({@code section-parentId}). */
  private static Object at(Object page, String key) {
    for (var step : key.split("-")) {
      page = valueOf(page, step);
    }
    return page;
  }

  /** {@code value} as one text whichever side wrote it: typed by the page, or from the wire. */
  static String canonical(Object value) {
    return canonical(value, 0);
  }

  private static String canonical(Object value, int depth) {
    if (value == null || depth > 16) {
      return "";
    }
    if (value instanceof java.util.Optional<?> optional) {
      return canonical(optional.orElse(null), depth + 1);
    }
    if (value instanceof Enum<?> e) {
      return e.name();
    }
    if (value instanceof Number number) {
      try {
        var decimal = new java.math.BigDecimal(number.toString());
        return decimal.signum() == 0 ? "0" : decimal.stripTrailingZeros().toPlainString();
      } catch (NumberFormatException notDecimal) {
        return number.toString();
      }
    }
    if (value instanceof CharSequence || value instanceof Boolean || value instanceof Character) {
      return value.toString();
    }
    if (value instanceof Map<?, ?> map) {
      var said = new java.util.TreeMap<String, String>();
      map.forEach(
          (k, v) -> {
            var text = canonical(v, depth + 1);
            if (!String.valueOf(k).startsWith("_") && !text.isEmpty()) {
              said.put(String.valueOf(k), text);
            }
          });
      return json(said);
    }
    if (value instanceof java.util.Collection<?> many) {
      return json(many.stream().map(v -> canonical(v, depth + 1)).toList());
    }
    if (value.getClass().isArray()) {
      var many = new ArrayList<String>();
      for (int i = 0; i < java.lang.reflect.Array.getLength(value); i++) {
        many.add(canonical(java.lang.reflect.Array.get(value, i), depth + 1));
      }
      return json(many);
    }
    if (isApplications(value.getClass())) {
      var fields = new LinkedHashMap<String, Object>();
      for (var f : getAllFields(value.getClass())) {
        if (!Modifier.isStatic(f.getModifiers()) && !f.isSynthetic()) {
          fields.put(f.getName(), read(f, value));
        }
      }
      return canonical(fields, depth + 1);
    }
    try {
      var wire = io.mateu.core.infra.WireMapper.shared().convertValue(value, Object.class);
      return wire == null || wire.getClass() == value.getClass()
          ? String.valueOf(value)
          : canonical(wire, depth + 1);
    } catch (RuntimeException noWireValue) {
      return "?" + value.getClass().getName(); // the request cannot say it
    }
  }

  private static String json(Object value) {
    try {
      return io.mateu.core.infra.WireMapper.shared().writeValueAsString(value);
    } catch (com.fasterxml.jackson.core.JsonProcessingException impossible) {
      throw new IllegalStateException(impossible);
    }
  }

  /** How a value too long for a seal is said in it. */
  private static final String DIGEST = "#sha256:";

  /** A value as a seal says it: one too long, by its digest. */
  private static Object sealedForm(Object value) {
    if (value == null || value instanceof Number || value instanceof Boolean) {
      return value;
    }
    var text = canonical(value);
    var plain = !(value instanceof Map) && !(value instanceof java.util.Collection);
    if (plain && text.length() <= 100) {
      return text;
    }
    try {
      return DIGEST
          + java.util.HexFormat.of()
              .formatHex(
                  java.security.MessageDigest.getInstance("SHA-256")
                      .digest(text.getBytes(java.nio.charset.StandardCharsets.UTF_8)));
    } catch (java.security.NoSuchAlgorithmException impossible) {
      throw new IllegalStateException(impossible);
    }
  }

  private record Said(String key, boolean locked) {}

  /** The state key of the step a wizard is on. */
  private static final String POSITION = "position";

  private static boolean isWizard(Class<?> type) {
    return io.mateu.core.infra.declarative.orchestrators.wizard.Wizard.class.isAssignableFrom(type);
  }

  private static List<Field> stepsOf(Class<?> wizard) {
    return getAllFields(wizard).stream()
        .filter(
            f ->
                io.mateu.core.infra.declarative.orchestrators.wizard.WizardStep.class
                    .isAssignableFrom(f.getType()))
        .toList();
  }

  /**
   * The step the wizard is on, as this server said it when it drew it: it decides whose the values
   * its state holds flat are. Before it said any, a wizard is on its first; a request that says
   * another with no signature is of a page that is out of date.
   */
  private String position() {
    if (sealed.get(POSITION) != null) {
      return canonical(sealed.get(POSITION));
    }
    if (!startsHere(state)) {
      throw new io.mateu.uidl.UserFacingException(RELOAD);
    }
    return "0";
  }

  private static boolean startsHere(Map<String, Object> state) {
    return List.of("", "0").contains(canonical(state.get(POSITION)));
  }

  /**
   * A wizard's state holds the fields of its steps twice: in each step and flat, where the current
   * step's win, then the wizard's own, then the last step's. The flat ones, with the field each is
   * a copy of.
   */
  private Map<String, Said> flat() {
    var out = new LinkedHashMap<String, Said>();
    var steps = stepsOf(type);
    steps.forEach(step -> flatten(step, out));
    locks.keySet().forEach(out::remove);
    var position = position();
    for (int i = 0; i < steps.size(); i++) {
      if (String.valueOf(i).equals(position)) {
        flatten(steps.get(i), out);
      }
    }
    return out;
  }

  private void flatten(Field step, Map<String, Said> out) {
    var prefix = step.getName() + "-";
    locks.forEach(
        (key, locked) -> {
          if (key.startsWith(prefix)) {
            out.put(key.substring(prefix.length()), new Said(key, locked));
          }
        });
  }

  /**
   * What {@code seal}, a wizard's, says of the step of this type it is on: its step is bound as a
   * page of its own, of the values the wizard's state holds flat.
   */
  private Map<String, Object> ofItsWizard(UploadTickets.Seal seal, Map<String, Object> state) {
    var wizard =
        io.mateu.core.infra.declarative.orchestrators.wizard.WizardStep.class.isAssignableFrom(type)
            ? WireTypes.loadWithoutInit(seal.islandType())
            : null;
    var out = new LinkedHashMap<String, Object>();
    if (wizard != null && isWizard(wizard)) {
      var steps = stepsOf(wizard);
      for (int i = 0; i < steps.size(); i++) {
        if (steps.get(i).getType() == type
            && String.valueOf(i).equals(canonical(seal.scope().get(POSITION)))
            && String.valueOf(i).equals(canonical(state.get(POSITION)))) {
          var prefix = steps.get(i).getName() + "-";
          seal.scope()
              .forEach(
                  (key, value) -> {
                    if (key.startsWith(prefix)) {
                      out.put(key.substring(prefix.length()), value);
                    }
                  });
        }
      }
    }
    return out;
  }

  private static boolean nests(Field f) {
    var nested = f.getType();
    return !nested.isPrimitive()
        && !nested.isArray()
        && !nested.isEnum()
        && !nested.isInterface()
        && !WireTypes.isDeniedPackage(nested.getName())
        && !WireTypes.isFramework(nested);
  }

  private static final Map<Class<?>, Boolean> EMBEDS = new ConcurrentHashMap<>();

  /** Whether a page draws a list: one it (or a section of it) declares, or any its code builds. */
  private static boolean embeds(Class<?> type) {
    var known = EMBEDS.get(type);
    if (known == null) {
      known =
          io.mateu.uidl.interfaces.ComponentTreeSupplier.class.isAssignableFrom(type)
              || ScopeSeals.isAboutItself(type)
              || declaresList(type, Set.of());
      EMBEDS.put(type, known);
    }
    return known;
  }

  private static boolean declaresList(Class<?> type, Set<Class<?>> within) {
    var inside = new HashSet<>(within);
    inside.add(type);
    for (var f : getAllFields(type)) {
      if (Modifier.isStatic(f.getModifiers())) {
        continue;
      }
      if (ScopeSeals.listOf(f) != null
          || java.util.concurrent.Callable.class.isAssignableFrom(f.getType())
          || java.util.function.Supplier.class.isAssignableFrom(f.getType())
          || (nests(f) && !inside.contains(f.getType()) && declaresList(f.getType(), inside))) {
        return true;
      }
    }
    return false;
  }

  /** Whether a page may show a list at all: it embeds one, or has code of its own. */
  private static boolean opens(Class<?> type) {
    if (embeds(type)) {
      return true;
    }
    for (Class<?> c = type; c != null && isApplications(c); c = c.getSuperclass()) {
      for (var method : c.getDeclaredMethods()) {
        if (!method.isSynthetic()
            && !Modifier.isStatic(method.getModifiers())
            && !method.getName().matches("(get|set|is)[A-Z].*|equals|hashCode|toString|canEqual")) {
          return true;
        }
      }
    }
    return false;
  }

  private record Level(Class<?> type, List<String> path, Map<String, Object> state) {}

  /** Forgets what was read from the declarations (dev reload). */
  public static void invalidate() {
    FEEDING.clear();
    EditableNow.invalidate();
    EMBEDS.clear();
  }

  /**
   * {@code type}'s fields that say what a list it embeds is about. Empty for a page that embeds
   * none.
   */
  static List<String> feeding(Class<?> type) {
    var known = FEEDING.get(type);
    if (known != null) {
      return known;
    }
    List<Field> fields;
    try {
      fields = List.copyOf(getAllFields(type));
    } catch (RuntimeException | LinkageError unreadable) {
      return List.of();
    }
    var named = new HashSet<String>();
    var lists = new HashSet<Field>();
    for (var f : fields) {
      var list = ScopeSeals.listOf(f);
      if (list == null) {
        continue;
      }
      lists.add(f);
      named.addAll(ScopeSeals.sourcesOf(f, list));
    }
    if (ScopeSeals.isAboutItself(type)) {
      // what a master-detail or an editable view is about are its own fields
      named.addAll(ScopeSeals.simpleFields(type));
    }
    var result =
        fields.stream()
            .filter(f -> !lists.contains(f) && !Modifier.isStatic(f.getModifiers()))
            .map(Field::getName)
            .filter(named::contains)
            .distinct()
            .toList();
    FEEDING.put(type, result);
    return result;
  }

  /** {@code type} and the sections it nests that embed a list, with where each is and its state. */
  private static void levels(
      Class<?> type,
      Map<String, Object> state,
      List<String> path,
      Set<Class<?>> within,
      List<Level> out) {
    if (!feeding(type).isEmpty()) {
      out.add(new Level(type, path, state));
    }
    var inside = new HashSet<>(within);
    inside.add(type);
    for (var f : getAllFields(type)) {
      var nested = f.getType();
      if (Modifier.isStatic(f.getModifiers())
          || inside.contains(nested)
          || !nests(f)
          || ScopeSeals.listOf(f) != null) {
        continue;
      }
      var deeper = new ArrayList<>(path);
      deeper.add(f.getName());
      levels(nested, nestedState(state, f.getName()), deeper, inside, out);
    }
  }

  private static Map<String, Object> nestedState(Map<String, Object> state, String key) {
    var nested = new LinkedHashMap<String, Object>();
    if (state.get(key) instanceof Map<?, ?> map) {
      map.forEach((k, v) -> nested.put(String.valueOf(k), v));
    }
    state.forEach(
        (k, v) -> {
          if (k.startsWith(key + "-")) {
            nested.put(k.substring(key.length() + 1), v);
          }
        });
    return nested;
  }

  private static boolean says(Object value) {
    return value != null && !"".equals(value) && !"0".equals(String.valueOf(value));
  }

  private PageScope(
      Class<?> type,
      Map<String, Object> state,
      Map<String, Object> address,
      boolean record,
      Set<String> fixed,
      HttpRequest httpRequest,
      java.util.function.UnaryOperator<Object> silent,
      java.util.function.Function<Map<String, Object>, Map<String, Boolean>> server) {
    this.type = type;
    this.record = record;
    this.silent = silent;
    // what a file locks and the class of the page gives a value to is not the address's to say
    var shut = record ? Set.<String>of() : notFromTheAddress(type, address.keySet(), httpRequest);
    this.address = new LinkedHashMap<>(address);
    this.address.keySet().removeAll(shut);
    this.fixed = fixed;
    this.httpRequest = httpRequest;
    this.locks = locksOf(type, null, false, httpRequest);
    var code = EditableNow.byCode(type, SHAPE);
    if (record && code) {
      locks.replaceAll((key, locked) -> true); // what decides is not at hand
    }
    state = withoutQueriedSections(state, record ? List.of() : saidNow());
    this.state = new LinkedHashMap<>(state);
    var levels = new ArrayList<Level>();
    levels(type, state, List.of(), Set.of(), levels);
    var signed = false;
    if (!record && state.get(PAGE_SEAL) instanceof String token) {
      var seal = UploadTickets.openSeal(token, httpRequest);
      var ofItsWizard =
          seal != null && seal.origin().startsWith(ScopeSeals.PAGE_ORIGIN)
              ? ofItsWizard(seal, state)
              : Map.<String, Object>of();
      if (!ofItsWizard.isEmpty()
          || (seal != null
              && type.getName().equals(seal.islandType())
              && seal.origin().startsWith(ScopeSeals.PAGE_ORIGIN))) {
        sealed.putAll(ofItsWizard.isEmpty() ? seal.scope() : ofItsWizard);
        here = seal.origin().equals(ScopeSeals.PAGE_ORIGIN + pathOf(httpRequest));
        signed = true;
      }
    }
    var rq = httpRequest.runActionRq();
    // its code may make the list about any of its fields: the address says the ones it names. An
    // action keeps what the user typed in one they can edit, and Bound checks it before any seal
    var request = of(httpRequest);
    var byAddress = request != null && request.byAddress;
    if (!record && code && !byAddress) {
      var held = this.state;
      var brought =
          locks.entrySet().stream()
              .filter(
                  l ->
                      !l.getValue()
                          && !this.address.containsKey(l.getKey())
                          && !fixed.contains(l.getKey())
                          && stateAt(held, l.getKey()) != NOTHING_SAID
                          && stateAt(held, l.getKey()) != null)
              .map(Map.Entry::getKey)
              .toList();
      unsigned = !brought.isEmpty() && !signed;
      if (signed) {
        ask(brought, server);
      } else {
        locks.replaceAll((key, locked) -> true);
      }
    }
    var said = record ? List.<Said>of() : saidNow();
    var loads = (rq == null || NotAnAction.is(rq.actionId())) && embeds(type);
    for (var field : said) {
      var name = field.key();
      if (this.address.containsKey(name)
          && (loads || field.locked() || byAddress || !this.state.containsKey(name))
          && !(here && sealed.containsKey(name))) {
        put(List.of(), name, this.address.get(name));
      }
    }
    // the query string says what the page itself does not, of a field the user cannot edit
    for (var field : said) {
      var name = field.key();
      if (field.locked()
          && !name.contains("-")
          && !this.address.containsKey(name)
          && !fixed.contains(name)
          && !shut.contains(name)
          && queried(httpRequest, name) != null
          && !(sealed.containsKey(name)
              && canonical(sealedForm(this.state.get(name))).equals(canonical(sealed.get(name))))) {
        put(List.of(), name, asked(name));
      }
    }
    for (var level : levels) {
      for (var name : feeding(level.type())) {
        var path = new ArrayList<>(level.path());
        path.add(name);
        var key = String.join("-", path);
        var root = level.path().isEmpty();
        if (root && fixed.contains(name)) {
          continue;
        }
        var addressed = root && this.address.containsKey(name);
        var locked = locks.getOrDefault(key, true);
        if (unsigned && !addressed && says(level.state().get(name))) {
          throw new io.mateu.uidl.UserFacingException(RELOAD);
        }
        if (sealed.containsKey(key) && (locked || addressed) && (here || !addressed)) {
          put(level.path(), name, sealed.get(key));
        } else if (addressed) {
          put(level.path(), name, this.address.get(name));
        } else if (locked) {
          var asked = root && !shut.contains(name) ? asked(name) : null;
          if (asked == null
              && says(level.state().get(name))
              && !(root && onlyQueried(name, level.state().get(name)))) {
            claims.add(path);
          }
          put(level.path(), name, asked);
        }
      }
    }
    for (var field : said) {
      if ((field.locked() || this.address.containsKey(field.key()))
          && !fixed.contains(field.key())) {
        guarded.add(field.key());
      }
    }
  }

  private List<Said> saidNow() {
    return locks.entrySet().stream().map(l -> new Said(l.getKey(), l.getValue())).toList();
  }

  /**
   * What can be edited NOW, of a page whose code decides it. The server's page (its address, the
   * caller, what is signed) says what can be edited; that is taken from the request, and it is
   * asked again with it, until nothing changes. So whatever unlocks a field is something the user
   * could edit. A value stays only if its field can be edited in the end; what does not settle is
   * locked.
   */
  private void ask(
      List<String> brought,
      java.util.function.Function<Map<String, Object>, Map<String, Boolean>> server) {
    var says = new LinkedHashMap<String, Object>();
    for (var key : locks.keySet()) {
      var value = address.containsKey(key) ? address.get(key) : own(key);
      if (value != null) {
        says.put(key, value);
      }
    }
    var claims = new LinkedHashMap<String, Object>();
    for (var key : brought) {
      var value = stateAt(state, key);
      if (!canonical(value).equals(canonical(says.get(key)))) {
        claims.put(key, value);
      }
    }
    java.util.function.Function<Set<String>, Set<String>> can =
        accepted -> {
          var with = new LinkedHashMap<>(says);
          accepted.forEach(key -> with.put(key, claims.get(key)));
          var asked = server.apply(with);
          var free = new HashSet<String>();
          locks.forEach(
              (key, locked) -> {
                if (!locked && !asked.getOrDefault(key, true)) {
                  free.add(key);
                }
              });
          return free;
        };
    Set<String> before = Set.of();
    Set<String> taken = new HashSet<>();
    var barred = new HashSet<String>();
    var editable = can.apply(taken);
    var settled = false;
    for (int round = 0; round < ROUNDS; round++) {
      var now = new HashSet<>(editable);
      now.retainAll(claims.keySet());
      if (now.equals(taken)) {
        settled = true;
        break;
      }
      before = taken;
      taken = now;
      editable = can.apply(taken);
    }
    if (!settled) {
      for (var key : claims.keySet()) {
        if (before.contains(key) != taken.contains(key)) {
          barred.add(key);
        }
      }
      for (int round = 0; round < ROUNDS && !settled; round++) {
        taken.removeAll(barred);
        editable = can.apply(taken);
        var shut = new HashSet<>(taken);
        shut.removeAll(editable);
        barred.addAll(shut);
        settled = shut.isEmpty();
      }
      if (!settled) {
        editable = Set.of();
      }
    }
    for (var lock : locks.entrySet()) {
      var key = lock.getKey();
      lock.setValue(lock.getValue() || !editable.contains(key) || barred.contains(key));
      if (lock.getValue() && !address.containsKey(key) && !fixed.contains(key)) {
        var path = List.of(key.split("-"));
        put(path.subList(0, path.size() - 1), path.get(path.size() - 1), own(key));
      }
    }
  }

  /** What the server signed of {@code key}: a long value, as the request says it while it is it. */
  private Object own(String key) {
    var value = sealed.get(key);
    if (!String.valueOf(value).startsWith(DIGEST)) {
      return value;
    }
    var raw = stateAt(state, key);
    return raw != NOTHING_SAID && canonical(sealedForm(raw)).equals(canonical(value)) ? raw : null;
  }

  /**
   * Whether what the request says of {@code key} ({@code held}, once bound) is what the page's
   * seal, or its address, says.
   */
  private boolean confirmed(String key, Object raw, String held) {
    var addressed = address.containsKey(key);
    if (sealed.containsKey(key)
        && (here || !addressed)
        && canonical(sealedForm(raw)).equals(canonical(sealed.get(key)))) {
      return true;
    }
    var says = addressed ? address.get(key) : asked(key);
    return says != null && List.of(held, canonical(raw)).contains(canonical(says));
  }

  /** Whether a request asks for no action: a load. */
  private static final class NotAnAction {
    static boolean is(String actionId) {
      return actionId == null || actionId.isEmpty() || "__load__".equals(actionId);
    }
  }

  /**
   * Whether {@code value} is in the data only because the query string was laid over it: a link's
   * to say or not ({@link #asked}), never a claim of the request's state.
   */
  private boolean onlyQueried(String name, Object value) {
    var rq = httpRequest == null ? null : httpRequest.runActionRq();
    var sent = rq == null || rq.componentState() == null ? null : rq.componentState().get(name);
    var queried = queried(httpRequest, name);
    return !says(sent) && queried != null && canonical(queried).equals(canonical(value));
  }

  /**
   * What the query string says of a field the user cannot edit: only when the page says nothing.
   */
  private Object asked(String name) {
    var value = record ? null : queried(httpRequest, name);
    if (value == null) {
      return null;
    }
    if (saidAlone == null) {
      saidAlone = new Object[] {silent.apply(null), null};
    }
    if (!says(valueOf(saidAlone[0], name)) && saidAlone[0] != null && saidAlone[1] == null) {
      // what fills a field after the hooks: a master-detail's loading, the code that builds a tree
      saidAlone[1] = silent.apply(saidAlone[0]);
    }
    return says(valueOf(saidAlone[0], name)) ? null : value;
  }

  private static Object queried(HttpRequest httpRequest, String name) {
    var request = of(httpRequest);
    if (request != null && request.silent) {
      return null;
    }
    try {
      var value = httpRequest == null ? null : httpRequest.getParameterValue(name);
      return says(value) ? value : null;
    } catch (RuntimeException unreadable) {
      return null;
    }
  }

  private void put(List<String> path, String name, Object value) {
    var level = state;
    for (int i = 0; i < path.size(); i++) {
      level.remove(String.join("-", path.subList(i, path.size())) + "-" + name);
      if (!(level.get(path.get(i)) instanceof Map<?, ?>) && value == null) {
        return;
      }
      var nested = new LinkedHashMap<String, Object>();
      if (level.get(path.get(i)) instanceof Map<?, ?> map) {
        map.forEach((k, v) -> nested.put(String.valueOf(k), v));
      }
      level.put(path.get(i), nested);
      level = nested;
    }
    level.remove(name);
    if (value != null) {
      level.put(name, value);
    }
  }

  private static String pathOf(HttpRequest httpRequest) {
    var rq = httpRequest == null ? null : httpRequest.runActionRq();
    var route = rq == null || rq.route() == null ? "" : rq.route();
    return route.split("\\?", 2)[0].replaceAll("^/+|/+$", "");
  }

  /**
   * {@code state} without what only the query string says of a field inside a section that the user
   * cannot edit: a link fills the page's own fields, never those.
   */
  private Map<String, Object> withoutQueriedSections(Map<String, Object> state, List<Said> said) {
    var rq = httpRequest == null ? null : httpRequest.runActionRq();
    var sent = rq == null || rq.componentState() == null ? Map.of() : rq.componentState();
    var out = new LinkedHashMap<>(state);
    for (var field : said) {
      if (field.locked() && field.key().contains("-")) {
        out.keySet()
            .removeIf(
                k ->
                    k.replace('.', '-').equals(field.key())
                        && !sent.containsKey(k)
                        && queried(httpRequest, k) != null);
      }
    }
    return out;
  }

  /** Refuses the request when it claims a value the page itself does not say. */
  private void check(Object instance) {
    for (var claim : claims) {
      if (!says(at(instance, String.join("-", claim)))) {
        throw new MateuForbiddenException(
            "Forbidden: "
                + type.getName()
                + ": the request says '"
                + String.join("-", claim)
                + "', which only the page can");
      }
    }
  }

  private static Object valueOf(Object holder, String name) {
    if (holder == null) {
      return null;
    }
    for (var f : getAllFields(holder.getClass())) {
      if (f.getName().equals(name)) {
        try {
          f.setAccessible(true);
          return f.get(holder);
        } catch (IllegalAccessException | RuntimeException unreadable) {
          return null;
        }
      }
    }
    return null;
  }

  /** {@code increment} with each page's own values sealed: those its address does not say. */
  @SuppressWarnings("unchecked")
  public static UIIncrementDto seal(UIIncrementDto increment, HttpRequest httpRequest) {
    if (increment == null || increment.fragments() == null || httpRequest == null) {
      return increment;
    }
    var changed = false;
    var fragments = new ArrayList<UIFragmentDto>();
    var rq = httpRequest.runActionRq();
    for (var fragment : increment.fragments()) {
      var sealed = fragment;
      if (fragment != null) {
        var page = fragment.component() instanceof ServerSideComponentDto drawn ? drawn : null;
        // a drawn page's values travel in the fragment's state (and in its initial data, when that
        // is a map and not the view itself); an answer of state alone is the asking page's
        var initial =
            page != null && page.initialData() instanceof Map<?, ?> map
                ? (Map<String, Object>) map
                : null;
        var sent = fragment.state() instanceof Map<?, ?> map ? (Map<String, Object>) map : null;
        var values = sent != null ? sent : initial;
        var className =
            page != null
                ? page.serverSideType()
                : fragment.component() == null && rq != null ? rq.serverSideType() : null;
        var list = page == null ? null : answeredOf(className, httpRequest);
        if (list != null) {
          // a list an action answered with is a list of the page that did: as one it embeds
          var inside = ScopeSeals.insideAPage(list, values, httpRequest);
          fragments.add(
              fragment
                  .withComponent(page.withInitialData(inside))
                  .withState(sent == null ? null : inside));
          changed = true;
          continue;
        }
        var seal = values == null ? null : sealOf(className, values, httpRequest);
        if (seal != null) {
          if (initial != null) {
            sealed = sealed.withComponent(page.withInitialData(with(initial, seal)));
          }
          if (sent != null) {
            sealed = sealed.withState(with(sent, seal));
          }
          changed = true;
        }
      }
      fragments.add(sealed);
    }
    return changed ? increment.withFragments(fragments) : increment;
  }

  private static Object answeredOf(String className, HttpRequest httpRequest) {
    var request = of(httpRequest);
    return request == null
        ? null
        : request.answered.stream()
            .filter(list -> list.getClass().getName().equals(className))
            .findFirst()
            .orElse(null);
  }

  private static Map<String, Object> with(Map<String, Object> values, String seal) {
    var sealed = new LinkedHashMap<>(values);
    sealed.put(PAGE_SEAL, seal);
    return sealed;
  }

  /** The state of a page drawn inside another, with its seal: it answers on the page's route. */
  @SuppressWarnings("unchecked")
  public static Object sealedInside(Class<?> type, Object drawn, HttpRequest httpRequest) {
    if (!(drawn instanceof Map<?, ?>) || httpRequest == null) {
      return drawn;
    }
    var state = (Map<String, Object>) drawn;
    var seal = sealOf(type.getName(), state, httpRequest);
    return seal == null ? state : with(state, seal);
  }

  private static String sealOf(
      String className, Map<String, Object> initial, HttpRequest httpRequest) {
    var type = className == null ? null : WireTypes.loadWithoutInit(className);
    var request = of(httpRequest);
    // a page that did not come through here may say whatever the request did
    if (type == null
        || request == null
        || ScopeSeals.isList(type)
        || !isApplications(type)
        || request.known.stream().noneMatch(root -> root.getClass() == type)
        || !opens(type)) {
      return null;
    }
    var doubtful = request.pages.stream().anyMatch(page -> page.disagrees(request));
    var before =
        request.pages.stream()
            .filter(page -> page.page.getClass() == type)
            .map(page -> page.rule.sealed)
            .findFirst()
            .orElse(Map.of());
    var address = request.addressOf(type);
    var levels = new ArrayList<Level>();
    levels(type, initial, List.of(), Set.of(), levels);
    var feeds = new HashSet<String>();
    for (var level : levels) {
      for (var name : feeding(level.type())) {
        var path = new ArrayList<>(level.path());
        path.add(name);
        feeds.add(String.join("-", path));
      }
    }
    var scope = new java.util.TreeMap<String, Object>();
    // one whose code decides what can be edited says all it was drawn with: any of it may be locked
    // next, and a request of a page nobody signed says nothing new
    var code = EditableNow.byCode(type, SHAPE);
    if (code
        && request.pages.stream()
            .anyMatch(page -> page.rule.unsigned && page.page.getClass() == type)) {
      return null;
    }
    // what the caller may not see is not in the state, and is not to be read in its signature
    var unseen = unseen(type, httpRequest);
    for (var lock : locksOf(type, null, false, httpRequest).entrySet()) {
      var key = lock.getKey();
      if (unseen.stream().anyMatch(u -> key.equals(u) || key.startsWith(u + "-"))) {
        continue;
      }
      var value = stateAt(initial, key);
      if (value == NOTHING_SAID
          || (address.containsKey(key)
              ? canonical(address.get(key)).equals(canonical(value))
              : !(lock.getValue() || code))) {
        continue;
      }
      // nothing to say: the list has no parent, and a request that claims one is refused
      if (feeds.contains(key) && !says(value)) {
        continue;
      }
      var form = feeds.contains(key) && value instanceof Enum<?> e ? e.name() : value;
      form = feeds.contains(key) ? form : sealedForm(value);
      // in doubt, what the page says may have been made of what only the request said: nothing new
      if (!doubtful
          || (before.containsKey(key) && canonical(before.get(key)).equals(canonical(form)))) {
        scope.put(key, form);
      }
    }
    if (isWizard(type)
        && initial.get(POSITION) != null
        && request.pages.stream()
            .filter(page -> page.page.getClass() == type)
            .allMatch(
                page -> page.rule.sealed.containsKey(POSITION) || startsHere(page.rule.state))) {
      scope.put(POSITION, initial.get(POSITION));
    }
    return !code && scope.values().stream().allMatch(v -> canonical(v).isEmpty())
        ? null
        : UploadTickets.issueSeal(
            type.getName(), ScopeSeals.PAGE_ORIGIN + pathOf(httpRequest), scope, httpRequest);
  }

  private static final Object NOTHING_SAID = new Object();

  private static Object stateAt(Map<String, Object> state, String key) {
    var path = key.split("-");
    for (int i = 0; i < path.length - 1; i++) {
      state = nestedState(state, path[i]);
    }
    var name = path[path.length - 1];
    return state.containsKey(name) ? state.get(name) : NOTHING_SAID;
  }

  /**
   * {@code record}, rebuilt from its page's state, with what the STORED one says its lists are
   * about.
   */
  public static void keepStored(Object record, java.util.function.Supplier<Object> stored) {
    if (record == null || feeding(record.getClass()).isEmpty()) {
      return;
    }
    var original = stored.get();
    if (original == null || !record.getClass().isInstance(original)) {
      return;
    }
    for (var f : getAllFields(record.getClass())) {
      if (feeding(record.getClass()).contains(f.getName())) {
        try {
          f.setAccessible(true);
          io.mateu.core.infra.reflection.write.ValueWriter.setValue(f, record, f.get(original));
        } catch (Exception unsettable) {
          throw new MateuForbiddenException(
              "Forbidden: " + f.getName() + " cannot take the stored record's value");
        }
      }
    }
  }
}
