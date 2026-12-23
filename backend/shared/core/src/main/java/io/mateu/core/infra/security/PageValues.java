package io.mateu.core.infra.security;

import static io.mateu.core.infra.reflection.read.AllFieldsProvider.getAllFields;

import io.mateu.core.application.security.WireTypes;
import io.mateu.core.domain.out.componentmapper.EditableNow;
import io.mateu.core.domain.out.componentmapper.TechnicalId;
import io.mateu.core.domain.out.fragmentmapper.mappers.ValidationMapper;
import io.mateu.core.infra.WireMapper;
import io.mateu.core.infra.uploads.UploadTickets;
import io.mateu.dtos.ServerSideComponentDto;
import io.mateu.dtos.UIFragmentDto;
import io.mateu.dtos.UIIncrementDto;
import io.mateu.uidl.UserFacingException;
import io.mateu.uidl.interfaces.HttpRequest;
import java.lang.reflect.Field;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Supplier;
import lombok.extern.slf4j.Slf4j;

/**
 * What a page says of the fields its user cannot edit, for what the server does on its behalf.
 *
 * <p>A proxied REST source ({@code ${state.bookingId}} in its url, headers or body) and the
 * re-check of an action's {@code enabledWhen} read the state of the request. For a field the user
 * cannot edit, or the page's address names, that state is not the request's to say: {@link
 * #checked} answers it as the page does — its address, else what this server signed when it drew
 * the page ({@link #signed}), else the page built anew with nothing from the request. A page that
 * says something else with no signature (one opened before this version, or a made-up request) is
 * refused: the user reloads it.
 *
 * <p>Which fields those are is what the page is drawn with ({@link EditableNow}). When its code
 * decides, the server's page (its address, the caller, what is signed) says what can be edited;
 * that is taken from the request, and it is asked again with it, until nothing changes. A value
 * stays only if its field can be edited in the end; what does not settle, or fails, is locked.
 */
@Slf4j
public final class PageValues {

  /** The state key a page's signature travels under. */
  public static final String PAGE_SEAL = "_pageSeal";

  /** The fields a page's YAML layout, or a business component it draws, locks for the caller. */
  public static final String LOCKED_ELSEWHERE = "_pageValues#lockedElsewhere";

  private static final String SETTLED = "_pageValues#settled";

  /**
   * How many times a page is asked what can be edited of it before what still changes counts as
   * locked.
   */
  private static final int ROUNDS = 5;

  private static final String POSITION = "position";
  private static final String SAYS = "_pageValues";
  private static final String RECORD = "_pageValues#record";
  private static final String WHOLE = "_pageValues#whole";
  private static final String DIGEST = "#sha256:";
  private static final long TTL_SECONDS = 8 * 3600;
  private static final String RELOAD = "This page is out of date. Reload it and try again.";

  /** {@code from}: where the page object holds it. */
  private record Said(String key, boolean locked, String from) {}

  private record Opened(Map<String, Object> values, boolean here) {}

  /**
   * A request's state, what is left of it once what the page's code locks is the page's, and what
   * can be edited then: its code is not run again for it.
   */
  private record Settled(
      Map<String, Object> sent, Map<String, Object> state, Map<String, Boolean> now) {}

  private static final EditableNow.Shape SHAPE =
      new EditableNow.Shape() {
        @Override
        public boolean skips(Field f) {
          return f.getName().startsWith("_")
              || WireTypes.isFramework(f.getDeclaringClass())
              || EditableNow.isList(f)
              || (!isSection(f)
                  && (WireTypes.isFramework(f.getType())
                      || java.util.concurrent.Callable.class.isAssignableFrom(f.getType())
                      || Supplier.class.isAssignableFrom(f.getType())));
        }

        @Override
        public boolean isSection(Field f) {
          return isApplications(f.getType());
        }

        @Override
        public boolean isFramework(Class<?> type) {
          return WireTypes.isFramework(type);
        }
      };

  private PageValues() {}

  /**
   * What is declared of every field of {@code type}, for this request's caller; with {@code page},
   * what its code says too.
   */
  private static Map<String, Boolean> locksOf(
      Class<?> type, Object page, boolean creating, HttpRequest httpRequest) {
    var locks = EditableNow.locks(type, page, creating, SHAPE, httpRequest);
    var elsewhere = new HashSet<String>();
    if (httpRequest.getAttribute(LOCKED_ELSEWHERE) instanceof java.util.Collection<?> names) {
      names.forEach(name -> elsewhere.add(String.valueOf(name)));
    }
    elsewhere.addAll(ClientLockedFields.lockedFor(type, httpRequest));
    locks.replaceAll((key, locked) -> locked || elsewhere.contains(key.split("-", 2)[0]));
    return locks;
  }

  /** What can be edited of a record: not the id its store gave it, on its edit form. */
  private static Map<String, Boolean> recordLocks(
      Class<?> type, Object record, HttpRequest httpRequest) {
    var creating =
        Boolean.TRUE.equals(httpRequest.getAttribute(ValidationMapper.FOR_CREATION_FORM));
    var locks = locksOf(type, record, creating, httpRequest);
    var id = TechnicalId.of(type);
    if (!creating
        && id != null
        && httpRequest.getAttribute(TechnicalId.EDITED_RECORD_CLASS) == type) {
      locks.computeIfPresent(id, (key, locked) -> true);
    }
    return locks;
  }

  /** The record this request is of is a crud's: its store gave it the id it has. */
  public static void ofACrud(Class<?> record, HttpRequest httpRequest) {
    httpRequest.setAttribute(TechnicalId.EDITED_RECORD_CLASS, record);
  }

  /** For the tests: what the server's page says of each field of {@code type}, in this request. */
  static Map<String, Boolean> declaredLocks(Class<?> type, HttpRequest httpRequest) {
    return isAPage(type, httpRequest)
        ? locksOf(type, null, false, httpRequest)
        : recordLocks(type, null, httpRequest);
  }

  static boolean isAPage(Class<?> type, HttpRequest httpRequest) {
    return type == pageType(httpRequest);
  }

  static boolean decidesByCode(Class<?> type) {
    return EditableNow.byCode(type, SHAPE);
  }

  static Set<String> unseen(Class<?> type, HttpRequest httpRequest) {
    return EditableNow.unseen(type, SHAPE, httpRequest);
  }

  /** What the address says: the path parameters of the route and what the route table fixes. */
  static Map<String, Object> address(HttpRequest httpRequest) {
    var says = new LinkedHashMap<String, Object>();
    var match = matchOf(httpRequest);
    if (match != null) {
      says.putAll(match.pathParams());
      if (match.entry() != null) {
        says.putAll(match.entry().fixedParams());
      }
    }
    return says;
  }

  private static io.mateu.uidl.data.RouteTable.Match matchOf(HttpRequest httpRequest) {
    var registry = io.mateu.core.application.runaction.RouteChains.registry();
    return registry == null ? null : registry.match(pathOf(httpRequest)).orElse(null);
  }

  /** The page of this request; null for a list, or a page with no class. */
  private static Class<?> pageType(HttpRequest httpRequest) {
    var rq = httpRequest == null ? null : httpRequest.runActionRq();
    if (rq == null) {
      return null;
    }
    var name = rq.serverSideType();
    if (name == null || name.isBlank()) {
      var match = matchOf(httpRequest);
      name = match != null && match.entry() != null ? match.entry().viewModel() : null;
    }
    var type = name == null ? null : WireTypes.loadWithoutInit(name);
    return type != null && isPage(type) ? type : null;
  }

  /** The state of this request, as {@link #settled} left it. */
  private static Map<String, Object> stateOf(HttpRequest httpRequest) {
    var sent = httpRequest.runActionRq().componentState();
    return httpRequest.getAttribute(SETTLED) instanceof Settled settled && settled.sent() == sent
        ? settled.state()
        : sent;
  }

  /** {@code state} without what this request's caller may not see: for a text they are shown. */
  public static Map<String, Object> seen(Map<String, Object> state, HttpRequest httpRequest) {
    var out = new LinkedHashMap<String, Object>(state == null ? Map.of() : state);
    var types = new ArrayList<Class<?>>();
    types.add(pageType(httpRequest));
    if (httpRequest.getAttribute(RECORD) instanceof Supplier<?> stored && stored.get() != null) {
      types.add(stored.get().getClass());
    }
    for (var type : types) {
      if (type != null) {
        unseen(type, httpRequest).forEach(key -> lay(out, key, null));
      }
    }
    return out;
  }

  /**
   * {@code state}, this request's, with what the server signed in the fields the page's code has
   * locked since: what was typed in one while it could be edited is not of the page any more. The
   * same one when there is nothing to change.
   */
  public static Map<String, Object> settled(Map<String, Object> state, HttpRequest httpRequest) {
    var type = pageType(httpRequest);
    if (type == null || state == null || !decidesByCode(type)) {
      return state;
    }
    var opened = open(type, httpRequest);
    if (opened == null) {
      return state;
    }
    var address = address(httpRequest);
    var declared = locksOf(type, null, false, httpRequest);
    var out = new LinkedHashMap<>(state);
    var now = asked(type, address, opened.values(), declared, httpRequest);
    now.forEach(
        (key, locked) -> {
          if (locked
              && !declared.get(key)
              && !address.containsKey(key)
              && stateAt(state, key) != null) {
            lay(out, key, own(opened.values(), key, state));
          }
        });
    httpRequest.setAttribute(
        SETTLED, new Settled(httpRequest.runActionRq().componentState(), out, now));
    return out;
  }

  /** What the server signed of {@code key}: a long value, as the request says it while it is it. */
  private static Object own(Map<String, Object> values, String key, Map<String, Object> state) {
    var value = values.get(key);
    if (!String.valueOf(value).startsWith(DIGEST)) {
      return value;
    }
    var raw = stateAt(state, key);
    return canonical(brief(raw)).equals(canonical(value)) ? raw : null;
  }

  /** What can be edited NOW, of a page whose code decides it: see the class. */
  private static Map<String, Boolean> asked(
      Class<?> type,
      Map<String, Object> address,
      Map<String, Object> values,
      Map<String, Boolean> declared,
      HttpRequest httpRequest) {
    var state = stateOf(httpRequest);
    var says = new LinkedHashMap<String, Object>();
    var claims = new LinkedHashMap<String, Object>();
    declared.forEach(
        (key, locked) -> {
          var value = address.containsKey(key) ? address.get(key) : own(values, key, state);
          if (value != null) {
            says.put(key, value);
          }
          var raw = stateAt(state, key);
          if (!locked
              && !address.containsKey(key)
              && raw != null
              && !canonical(raw).equals(canonical(value))) {
            claims.put(key, raw);
          }
        });
    java.util.function.Function<Set<String>, Set<String>> can =
        accepted -> {
          var with = new LinkedHashMap<>(says);
          accepted.forEach(key -> with.put(key, claims.get(key)));
          var now = serversLocks(type, with, httpRequest);
          var free = new HashSet<String>();
          declared.forEach(
              (key, locked) -> {
                if (!locked && !now.getOrDefault(key, true)) {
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
    var out = new LinkedHashMap<String, Boolean>();
    for (var lock : declared.entrySet()) {
      var key = lock.getKey();
      out.put(key, lock.getValue() || !editable.contains(key) || barred.contains(key));
    }
    return out;
  }

  /** What can be edited of the page as the server builds it when it says {@code says} itself. */
  private static Map<String, Boolean> serversLocks(
      Class<?> type, Map<String, Object> says, HttpRequest httpRequest) {
    try {
      var state = new LinkedHashMap<String, Object>();
      says.forEach((key, value) -> lay(state, key, value));
      var quiet = quiet(httpRequest);
      // what the server said itself is not the caller's to be refused
      Object page =
          io.mateu.core.domain.FieldAccess.asServer(
              () -> io.mateu.uidl.interfaces.MateuInstanceFactory.newInstance(type, state, quiet));
      hydrate(page, quiet);
      return locksOf(type, page, false, quiet);
    } catch (RuntimeException | LinkageError unknown) {
      log.warn(
          "{} could not be built to ask what can be edited of it: {}",
          type.getName(),
          unknown.toString());
      return Map.of(); // whoever cannot say does not unlock
    }
  }

  private static HttpRequest quiet(HttpRequest httpRequest) {
    return io.mateu.core.domain.RequestOverride.withRunActionRq(
        httpRequest,
        io.mateu.core.domain.RequestOverride.copy(
            httpRequest.runActionRq(), new LinkedHashMap<>(), new LinkedHashMap<>()));
  }

  private static void hydrate(Object page, HttpRequest quiet) {
    if (page instanceof io.mateu.uidl.interfaces.Hydratable hydratable) {
      hydratable.hydrate(quiet);
    }
    io.mateu.core.domain.RequestBound.bind(page, quiet);
    if (page instanceof io.mateu.uidl.interfaces.PostHydrationHandler handler) {
      handler.onHydrated(quiet);
    }
  }

  /**
   * {@code state} — a request's, with whatever its parameters or its rows laid over it — with every
   * field the request may not decide as the page says it. {@code but}: left as they are.
   */
  public static Map<String, Object> checked(
      Map<String, Object> state, HttpRequest httpRequest, String... but) {
    var known = new LinkedHashMap<String, Object>(state == null ? Map.of() : state);
    var says = new LinkedHashMap<>(says(httpRequest));
    List.of(but).forEach(says::remove);
    says.forEach((key, value) -> lay(known, key, value));
    return known;
  }

  /**
   * The request's state is of a record {@code stored} answers as the store holds it: what the user
   * cannot edit of it is that one's to say.
   */
  public static void ofRecord(Supplier<Object> stored, HttpRequest httpRequest) {
    ofRecord(stored, false, httpRequest);
  }

  /**
   * The same; {@code whole}: on a page that edits nothing, where every field is the stored one's to
   * say. It is loaded once, and only when something asks.
   */
  public static void ofRecord(Supplier<Object> stored, boolean whole, HttpRequest httpRequest) {
    var once = new Object[2];
    Supplier<Object> loaded =
        () -> {
          if (once[1] == null) {
            once[1] = true;
            try {
              once[0] = stored.get();
            } catch (IllegalArgumentException | java.util.NoSuchElementException gone) {
              once[0] = null; // a record the store does not have, or whose id it rejects
            }
          }
          return once[0];
        };
    httpRequest.setAttribute(RECORD, loaded);
    httpRequest.setAttribute(WHOLE, whole);
    httpRequest.setAttribute(SAYS, null);
  }

  /** Whether this request is of a stored record: null when of none, else whether it is there. */
  public static Boolean recordIsThere(HttpRequest httpRequest) {
    return httpRequest.getAttribute(RECORD) instanceof Supplier<?> stored
        ? stored.get() != null
        : null;
  }

  @SuppressWarnings("unchecked")
  private static Map<String, Object> says(HttpRequest httpRequest) {
    if (httpRequest == null || httpRequest.runActionRq() == null) {
      return Map.of();
    }
    if (!(httpRequest.getAttribute(SAYS) instanceof Map<?, ?>)) {
      httpRequest.setAttribute(SAYS, pageSays(httpRequest, false));
    }
    return (Map<String, Object>) httpRequest.getAttribute(SAYS);
  }

  /**
   * {@code onlySent}: of the fields the request says something of. To know whether it is right the
   * page is not built anew for the others.
   */
  private static Map<String, Object> pageSays(HttpRequest httpRequest, boolean onlySent) {
    var state = stateOf(httpRequest);
    var says = new LinkedHashMap<>(address(httpRequest));
    if (httpRequest.getAttribute(RECORD) instanceof Supplier<?> stored) {
      var record = stored.get();
      if (record != null) {
        recordLocks(record.getClass(), record, httpRequest)
            .forEach(
                (key, locked) -> {
                  if (locked || Boolean.TRUE.equals(httpRequest.getAttribute(WHOLE))) {
                    says.put(key, onTheWire(at(record, key)));
                  }
                });
      }
      return says;
    }
    var type = pageType(httpRequest);
    if (type == null) {
      return says;
    }
    var address = new LinkedHashMap<>(says);
    says.clear();
    var opened = open(type, httpRequest);
    Object silent = null;
    var locks = locksOf(type, null, false, httpRequest);
    if (decidesByCode(type)) {
      if (opened != null) {
        locks =
            httpRequest.getAttribute(SETTLED) instanceof Settled settled && settled.state() == state
                ? settled.now()
                : asked(type, address, opened.values(), locks, httpRequest);
      } else {
        for (var lock : locks.entrySet()) {
          if (!lock.getValue()
              && !address.containsKey(lock.getKey())
              && stateAt(state, lock.getKey()) != null) {
            throw new UserFacingException(RELOAD);
          }
        }
        locks.replaceAll((key, locked) -> true);
      }
    }
    for (var field : saidOf(type, locks, opened == null ? Map.of() : opened.values())) {
      var key = field.key();
      var raw = stateAt(state, key);
      if (onlySent && canonical(raw).isEmpty()) {
        continue;
      }
      if (opened != null
          && opened.values().containsKey(key)
          && (opened.here() || !address.containsKey(key))
          && canonical(brief(raw)).equals(canonical(opened.values().get(key)))) {
        says.put(key, raw);
      } else if (address.containsKey(key)) {
        says.put(key, address.get(key));
      } else if (field.locked() && opened != null && opened.values().containsKey(key)) {
        var own = opened.values().get(key);
        says.put(key, String.valueOf(own).startsWith(DIGEST) ? null : own);
      } else if (field.locked()) {
        Object said = 0; // where every wizard starts: no need to build one to know it
        if (!isWizard(type) || !POSITION.equals(key)) {
          silent = silent == null ? silent(type, address, httpRequest) : silent;
          said = onTheWire(at(silent, field.from()));
        }
        says.put(key, canonical(said).isEmpty() ? httpRequest.getParameterValue(key) : said);
        if (opened == null
            && !canonical(raw).isEmpty()
            && !canonical(raw).equals(canonical(says.get(key)))) {
          throw new UserFacingException(RELOAD);
        }
      }
    }
    return says;
  }

  /** The page as its own code leaves it when the request says nothing (as far as its code gets). */
  private static Object silent(
      Class<?> type, Map<String, Object> address, HttpRequest httpRequest) {
    var quiet = quiet(httpRequest);
    Object page = io.mateu.uidl.interfaces.MateuInstanceFactory.newInstance(type, address, quiet);
    try {
      hydrate(page, quiet);
    } catch (RuntimeException untilThen) {
      return page; // what it says until then is what it says
    }
    return page;
  }

  /** {@code increment}, each page of it with the signature of what it says ({@link PageValues}). */
  @SuppressWarnings("unchecked")
  public static UIIncrementDto signed(UIIncrementDto increment, HttpRequest httpRequest) {
    if (increment == null || increment.fragments() == null || httpRequest == null) {
      return increment;
    }
    var fragments = new ArrayList<UIFragmentDto>();
    for (var fragment : increment.fragments()) {
      var page =
          fragment != null && fragment.component() instanceof ServerSideComponentDto drawn
              ? drawn
              : null;
      var type = page == null ? null : WireTypes.loadWithoutInit(page.serverSideType());
      var state =
          page == null
              ? null
              : fragment.state() instanceof Map<?, ?> sent ? sent : page.initialData();
      if (type != null && state instanceof Map<?, ?> values && isAskedFor(type, page)) {
        var signed = signed(type, (Map<String, Object>) values, httpRequest);
        fragment =
            fragment.state() instanceof Map<?, ?>
                ? fragment.withState(signed)
                : fragment.withComponent(page.withInitialData(signed));
      }
      fragments.add(fragment);
    }
    return increment.withFragments(fragments);
  }

  /** The state of a page of {@code type}, with the signature of what it says. */
  @SuppressWarnings("unchecked")
  public static Object signed(Class<?> type, Object drawn, HttpRequest httpRequest) {
    if (!(drawn instanceof Map<?, ?>) || !isPage(type) || httpRequest.runActionRq() == null) {
      return drawn;
    }
    var state = (Map<String, Object>) drawn;
    // what the request said and the page does not: nothing the page answers with is new then, for
    // its code may have made it of that
    boolean doubtful;
    try {
      var sent = stateOf(httpRequest);
      doubtful =
          pageSays(httpRequest, true).entrySet().stream()
              .anyMatch(
                  e ->
                      !canonical(stateAt(sent, e.getKey())).isEmpty()
                          && !canonical(stateAt(sent, e.getKey())).equals(canonical(e.getValue())));
    } catch (UserFacingException reload) {
      doubtful = true;
    }
    var opened = open(type, httpRequest);
    // one whose code decides what can be edited says all it was drawn with: any of it may be locked
    // next, and a request of a page nobody signed says nothing new
    var code = decidesByCode(type);
    if (code && doubtful && opened == null && type == pageType(httpRequest)) {
      return drawn;
    }
    // what the caller may not see is not in the state, and is not to be read in its signature
    var unseen = unseen(type, httpRequest);
    var values = new LinkedHashMap<String, Object>();
    for (var field : saidOf(type, locksOf(type, null, false, httpRequest), state)) {
      if (unseen.stream()
          .anyMatch(u -> field.from().equals(u) || field.from().startsWith(u + "-"))) {
        continue;
      }
      var value = brief(onTheWire(stateAt(state, field.key())));
      if ((field.locked() || code)
          && (!doubtful
              || (opened != null
                  && canonical(opened.values().get(field.key())).equals(canonical(value))))) {
        values.put(field.key(), value);
      }
    }
    if (values.isEmpty() && !code) {
      return drawn;
    }
    var until = System.currentTimeMillis() / 1000 + TTL_SECONDS;
    var payload =
        json(
            java.util.Arrays.asList(
                type.getName(),
                pathOf(httpRequest),
                UploadTickets.callerHash(httpRequest),
                until,
                values));
    var signed = new LinkedHashMap<>(state);
    signed.put(
        PAGE_SEAL,
        HexFormat.of().formatHex(payload.getBytes(StandardCharsets.UTF_8))
            + "."
            + UploadTickets.signatureOf("page-values|" + payload));
    return signed;
  }

  private static Opened open(Class<?> type, HttpRequest httpRequest) {
    var state = stateOf(httpRequest);
    if (state == null || !(state.get(PAGE_SEAL) instanceof String token) || !token.contains(".")) {
      return null;
    }
    try {
      var payload =
          new String(
              HexFormat.of().parseHex(token.substring(0, token.indexOf('.'))),
              StandardCharsets.UTF_8);
      if (!java.security.MessageDigest.isEqual(
          UploadTickets.signatureOf("page-values|" + payload).getBytes(StandardCharsets.UTF_8),
          token.substring(token.indexOf('.') + 1).getBytes(StandardCharsets.UTF_8))) {
        return null;
      }
      var said = WireMapper.shared().readTree(payload);
      if (!type.getName().equals(said.path(0).asText())
          || !UploadTickets.callerHash(httpRequest).equals(said.path(2).asText())
          || said.path(3).asLong() < System.currentTimeMillis() / 1000) {
        return null;
      }
      @SuppressWarnings("unchecked")
      Map<String, Object> values = WireMapper.shared().convertValue(said.path(4), Map.class);
      return new Opened(values, pathOf(httpRequest).equals(said.path(1).asText()));
    } catch (com.fasterxml.jackson.core.JsonProcessingException | IllegalArgumentException forged) {
      return null;
    }
  }

  /** Whether the server does anything for this page that reads its state. */
  private static boolean isAskedFor(Class<?> type, ServerSideComponentDto page) {
    return decidesByCode(type)
        || (page.actions() != null
            && page.actions().stream().anyMatch(a -> "__restfetch__".equals(a.id())))
        || io.mateu.uidl.interfaces.ComponentTreeSupplier.class.isAssignableFrom(type)
        || io.mateu.uidl.interfaces.AppActionsSupplier.class.isAssignableFrom(type)
        || java.util.Arrays.stream(type.getMethods())
            .anyMatch(m -> !io.mateu.core.domain.ActionEnablement.declared(m).isNone());
  }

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

  private static boolean isPage(Class<?> type) {
    return isApplications(type)
        && !io.mateu.uidl.interfaces.Listing.class.isAssignableFrom(type)
        && !io.mateu.uidl.interfaces.ReactiveListing.class.isAssignableFrom(type)
        && (!io.mateu.core.infra.declarative.orchestrators.MultiView.class.isAssignableFrom(type)
            // a page of its own, though it is built as the hosts of lists are
            || io.mateu.core.infra.declarative.orchestrators.masterdetail.MasterDetailView.class
                .isAssignableFrom(type));
  }

  private static boolean isApplications(Class<?> type) {
    return !type.isArray()
        && !type.isPrimitive()
        && !type.isEnum()
        && !type.isInterface()
        && !WireTypes.isDeniedPackage(type.getName())
        && !WireTypes.isFramework(type);
  }

  /**
   * The same for a page that says {@code state}. A wizard's holds its steps' fields twice: in each
   * step and flat, where the current step's win, then the wizard's own, then the last step's.
   */
  private static List<Said> saidOf(
      Class<?> type, Map<String, Boolean> locks, Map<String, Object> state) {
    var own =
        locks.entrySet().stream().map(l -> new Said(l.getKey(), l.getValue(), l.getKey())).toList();
    if (!isWizard(type)) {
      return own;
    }
    var steps = stepsOf(type);
    var position = state == null ? "" : canonical(state.get(POSITION));
    var flat = new LinkedHashMap<String, Said>();
    for (var step : steps) {
      flatten(step, locks, flat);
    }
    own.forEach(field -> flat.put(field.key(), field));
    for (int i = 0; i < steps.size(); i++) {
      if (String.valueOf(i).equals(position.isEmpty() ? "0" : position)) {
        flatten(steps.get(i), locks, flat);
      }
    }
    // which step it is on is the wizard's to say too: it decides whose those are
    flat.put(POSITION, new Said(POSITION, true, POSITION));
    return List.copyOf(flat.values());
  }

  private static void flatten(Field step, Map<String, Boolean> locks, Map<String, Said> flat) {
    var prefix = step.getName() + "-";
    locks.forEach(
        (key, locked) -> {
          if (key.startsWith(prefix)) {
            flat.put(
                key.substring(prefix.length()),
                new Said(key.substring(prefix.length()), locked, key));
          }
        });
  }

  private static String pathOf(HttpRequest httpRequest) {
    var route = httpRequest.runActionRq().route();
    return (route == null ? "" : route).split("[?#]", 2)[0].replaceAll("^/+|/+$", "");
  }

  private static Object stateAt(Map<String, Object> state, String key) {
    var path = key.split("-");
    for (int i = 0; i < path.length - 1; i++) {
      state = nestedState(state, path[i]);
    }
    return state == null ? null : state.get(path[path.length - 1]);
  }

  private static Map<String, Object> nestedState(Map<String, Object> state, String key) {
    var nested = new LinkedHashMap<String, Object>();
    if (state != null && state.get(key) instanceof Map<?, ?> map) {
      map.forEach((k, v) -> nested.put(String.valueOf(k), v));
    }
    if (state != null) {
      state.forEach(
          (k, v) -> {
            if (k.startsWith(key + "-")) {
              nested.put(k.substring(key.length() + 1), v);
            }
          });
    }
    return nested;
  }

  private static void lay(Map<String, Object> state, String key, Object value) {
    state.keySet().removeIf(k -> !k.equals(key) && k.replace('.', '-').equals(key));
    int dash = key.indexOf('-');
    if (dash < 0) {
      state.put(key, value);
      return;
    }
    var inner = nestedState(state, key.substring(0, dash));
    lay(inner, key.substring(dash + 1), value);
    state.put(key.substring(0, dash), inner);
  }

  private static Object at(Object page, String key) {
    for (var step : key.split("-")) {
      Object value = null;
      for (var f : page == null ? List.<Field>of() : getAllFields(page.getClass())) {
        if (f.getName().equals(step)) {
          try {
            f.setAccessible(true);
            value = f.get(page);
          } catch (IllegalAccessException | RuntimeException unreadable) {
            return null;
          }
        }
      }
      page = value;
    }
    return page;
  }

  private static Object onTheWire(Object value) {
    if (value == null
        || value instanceof String
        || value instanceof Number
        || value instanceof Boolean) {
      return value;
    }
    try {
      return value instanceof Enum<?> e
          ? e.name()
          : WireMapper.shared().convertValue(value, Object.class);
    } catch (IllegalArgumentException noWireValue) {
      return null;
    }
  }

  private static String canonical(Object value) {
    if (value == null) {
      return "";
    }
    if (value instanceof Number number) {
      var exact = new java.math.BigDecimal(number.toString());
      return exact.signum() == 0 ? "0" : exact.stripTrailingZeros().toPlainString();
    }
    return value instanceof Map || value instanceof java.util.Collection
        ? json(value)
        : String.valueOf(value);
  }

  private static Object brief(Object value) {
    var text = canonical(value);
    if (text.length() <= 100
        && !(value instanceof Map)
        && !(value instanceof java.util.Collection)) {
      return value;
    }
    try {
      return DIGEST
          + HexFormat.of()
              .formatHex(
                  java.security.MessageDigest.getInstance("SHA-256")
                      .digest(text.getBytes(StandardCharsets.UTF_8)));
    } catch (java.security.NoSuchAlgorithmException impossible) {
      throw new IllegalStateException(impossible);
    }
  }

  private static String json(Object value) {
    try {
      return WireMapper.shared().writeValueAsString(value);
    } catch (com.fasterxml.jackson.core.JsonProcessingException impossible) {
      throw new IllegalStateException(impossible);
    }
  }
}
