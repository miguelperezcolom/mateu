package io.mateu.core.infra.security;

import static io.mateu.core.infra.reflection.read.AllFieldsProvider.getAllFields;

import io.mateu.core.application.security.WireTypes;
import io.mateu.core.infra.WireMapper;
import io.mateu.core.infra.reflection.MetaAnnotations;
import io.mateu.core.infra.uploads.UploadTickets;
import io.mateu.dtos.ServerSideComponentDto;
import io.mateu.dtos.UIFragmentDto;
import io.mateu.dtos.UIIncrementDto;
import io.mateu.uidl.UserFacingException;
import io.mateu.uidl.interfaces.HttpRequest;
import java.lang.reflect.Field;
import java.lang.reflect.Modifier;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Supplier;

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
 */
public final class PageValues {

  /** The state key a page's signature travels under. */
  public static final String PAGE_SEAL = "_pageSeal";

  private static final String SAYS = "_pageValues";
  private static final String RECORD = "_pageValues#record";
  private static final String WHOLE = "_pageValues#whole";
  private static final String DIGEST = "#sha256:";
  private static final long TTL_SECONDS = 8 * 3600;
  private static final String RELOAD = "This page is out of date. Reload it and try again.";

  /** {@code from}: where the page object holds it. */
  private record Said(String key, boolean locked, String from) {}

  private record Opened(Map<String, Object> values, boolean here) {}

  private PageValues() {}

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
    var rq = httpRequest.runActionRq();
    var says = new LinkedHashMap<String, Object>();
    var registry = io.mateu.core.application.runaction.RouteChains.registry();
    var match = registry == null ? null : registry.match(pathOf(httpRequest)).orElse(null);
    if (match != null) {
      says.putAll(match.pathParams());
      if (match.entry() != null) {
        says.putAll(match.entry().fixedParams());
      }
    }
    if (httpRequest.getAttribute(RECORD) instanceof Supplier<?> stored) {
      var record = stored.get();
      if (record != null) {
        said(record.getClass(), "", Set.of(), new ArrayList<>()).stream()
            .filter(f -> f.locked() || Boolean.TRUE.equals(httpRequest.getAttribute(WHOLE)))
            .forEach(f -> says.put(f.key(), onTheWire(at(record, f.key()))));
      }
      return says;
    }
    var name =
        rq.serverSideType() != null && !rq.serverSideType().isBlank()
            ? rq.serverSideType()
            : match != null && match.entry() != null ? match.entry().viewModel() : null;
    var type = name == null ? null : WireTypes.loadWithoutInit(name);
    if (type == null || !isPage(type)) {
      return says;
    }
    var address = new LinkedHashMap<>(says);
    says.clear();
    var opened = open(type, httpRequest);
    Object silent = null;
    for (var field : saidOf(type, opened == null ? Map.of() : opened.values())) {
      var key = field.key();
      var raw = stateAt(rq.componentState(), key);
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
        silent = silent == null ? silent(type, address, httpRequest) : silent;
        var said = onTheWire(at(silent, field.from()));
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
    var quiet =
        io.mateu.core.domain.RequestOverride.withRunActionRq(
            httpRequest,
            io.mateu.core.domain.RequestOverride.copy(
                httpRequest.runActionRq(), new LinkedHashMap<>(), new LinkedHashMap<>()));
    Object page = io.mateu.uidl.interfaces.MateuInstanceFactory.newInstance(type, address, quiet);
    try {
      if (page instanceof io.mateu.uidl.interfaces.Hydratable hydratable) {
        hydratable.hydrate(quiet);
      }
      io.mateu.core.domain.RequestBound.bind(page, quiet);
      if (page instanceof io.mateu.uidl.interfaces.PostHydrationHandler handler) {
        handler.onHydrated(quiet);
      }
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
      var sent = httpRequest.runActionRq().componentState();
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
    var values = new LinkedHashMap<String, Object>();
    for (var field : saidOf(type, state)) {
      var value = brief(onTheWire(stateAt(state, field.key())));
      if (field.locked()
          && (!doubtful
              || (opened != null
                  && canonical(opened.values().get(field.key())).equals(canonical(value))))) {
        values.put(field.key(), value);
      }
    }
    if (values.isEmpty()) {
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
    var state = httpRequest.runActionRq().componentState();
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
    return (page.actions() != null
            && page.actions().stream().anyMatch(a -> "__restfetch__".equals(a.id())))
        || (io.mateu.uidl.interfaces.ComponentTreeSupplier.class.isAssignableFrom(type)
            // the framework draws a wizard, and its buttons are its methods and its steps'
            && !isWizard(type))
        || io.mateu.uidl.interfaces.AppActionsSupplier.class.isAssignableFrom(type)
        || declaresACondition(type)
        || (isWizard(type)
            && stepsOf(type).stream().anyMatch(step -> declaresACondition(step.getType())));
  }

  private static boolean declaresACondition(Class<?> type) {
    return java.util.Arrays.stream(type.getMethods())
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
  private static List<Said> saidOf(Class<?> type, Map<String, Object> state) {
    var own = said(type, "", Set.of(), new ArrayList<>());
    if (!isWizard(type)) {
      return own;
    }
    var steps = stepsOf(type);
    var position = state == null ? "" : canonical(state.get("position"));
    var flat = new LinkedHashMap<String, Said>();
    for (var step : steps) {
      flatten(type, step, flat);
    }
    own.forEach(field -> flat.put(field.key(), field));
    for (int i = 0; i < steps.size(); i++) {
      if (String.valueOf(i).equals(position.isEmpty() ? "0" : position)) {
        flatten(type, steps.get(i), flat);
      }
    }
    // which step it is on is the wizard's to say too: it decides whose those are
    flat.put("position", new Said("position", true, "position"));
    return List.copyOf(flat.values());
  }

  private static void flatten(Class<?> wizard, Field step, Map<String, Said> flat) {
    for (var field : said(step.getType(), "", Set.of(wizard), new ArrayList<>())) {
      flat.put(
          field.key(), new Said(field.key(), field.locked(), step.getName() + "-" + field.from()));
    }
  }

  /** Every field of {@code type} and of the sections it nests, and whether the user can edit it. */
  private static List<Said> said(
      Class<?> type, String prefix, Set<Class<?>> within, List<Said> out) {
    var whole = MetaAnnotations.isPresent(type, io.mateu.uidl.annotations.ReadOnly.class);
    var inside = new HashSet<>(within);
    inside.add(type);
    for (var f : getAllFields(type)) {
      if (Modifier.isStatic(f.getModifiers())
          || f.getName().startsWith("_")
          || WireTypes.isFramework(f.getDeclaringClass())) {
        continue;
      }
      if (!isApplications(f.getType())) {
        out.add(new Said(prefix + f.getName(), whole || isLocked(f), prefix + f.getName()));
      } else if (isPage(f.getType()) && !inside.contains(f.getType())) {
        said(f.getType(), prefix + f.getName() + "-", inside, out);
      }
    }
    return out;
  }

  private static boolean isLocked(Field f) {
    return MetaAnnotations.isPresent(f, io.mateu.uidl.annotations.ReadOnly.class)
        || MetaAnnotations.isPresent(f, io.mateu.uidl.annotations.PlainText.class)
        || !io.mateu.core.domain.out.componentmapper.FormFieldFilter.rendersInAnyForm(f);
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
