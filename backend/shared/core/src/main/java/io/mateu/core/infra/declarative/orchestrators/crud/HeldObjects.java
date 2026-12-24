package io.mateu.core.infra.declarative.orchestrators.crud;

import static io.mateu.core.infra.reflection.read.AllFieldsProvider.getAllFields;

import io.mateu.core.domain.FieldAccess;
import io.mateu.core.infra.reflection.MetaAnnotations;
import io.mateu.uidl.interfaces.HttpRequest;
import java.lang.reflect.Field;
import java.lang.reflect.Modifier;
import java.lang.reflect.ParameterizedType;
import java.lang.reflect.Type;
import java.lang.reflect.WildcardType;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.TreeMap;
import java.util.TreeSet;

/**
 * The objects a record being saved holds, as posted, with what the caller may not write inside them
 * taken from the stored record: an object's from the one in its place, a map's by its key, and a
 * list's from the row each one is.
 *
 * <p>A row is told by its id. Without one the user may write: an unchanged row is the one stored
 * that says the same; then {@code _rowNumber} says which it was, while no stored row is missing and
 * no unchanged one contradicts it (who draws a list again numbers it again); then the only one left
 * at its place, or any of them when they all protect the same. Otherwise the save is refused: a
 * guess would put one row's protected value into another. Only for rows with something protected
 * from the caller.
 */
@lombok.extern.slf4j.Slf4j
public final class HeldObjects {

  private static final int MAX_DEPTH = 8;

  private final HttpRequest httpRequest;

  /** What the user calls the list being looked at. */
  private String label;

  private HeldObjects(HttpRequest httpRequest) {
    this.httpRequest = httpRequest;
  }

  /** A stored value: as its state says it, and the object itself (null when it is not at hand). */
  private record Stored(Object said, Object object) {
    static final Stored NONE = new Stored(null, null);
  }

  /**
   * {@code posted} for {@code field} of {@code holder}, whose stored value is {@code said} in the
   * holder's state.
   */
  static Object of(
      Field field,
      Object posted,
      Object said,
      Object holder,
      boolean creation,
      HttpRequest httpRequest) {
    return of(field, field.getName(), posted, said, holder, creation, httpRequest);
  }

  /** {@code name}: the one the field has in the form. */
  private static Object of(
      Field field,
      String name,
      Object posted,
      Object said,
      Object holder,
      boolean creation,
      HttpRequest httpRequest) {
    var objects = new HeldObjects(httpRequest);
    objects.creation = creation;
    // with nothing stored to compare with, whoever has it does this (an offline edit)
    objects.fixes = holder != null || creation;
    objects.choice = objects.choiceOf(field, name, holder);
    objects.path = name;
    objects.label =
        io.mateu.core.domain.out.componentmapper.FieldMetadataExtractor.getLabel(
            field, holder, httpRequest);
    return objects.value(
        field.getGenericType(), posted, new Stored(said, FieldAccess.valueIn(field, holder)), 0);
  }

  /**
   * As {@link #of} for a page, or a step of one, that is made anew on each request: {@code posted}
   * for a {@code field} of it, laid over what its class puts there. Nothing says that it is still
   * the same object, so one with another id is not, and of a list only the rows that are surely the
   * same keep what is theirs: none is refused. {@code posted} itself when there is nothing to keep.
   */
  public static Object ofPage(Field field, Object posted, Object page, HttpRequest httpRequest) {
    var held = FieldAccess.valueIn(field, page);
    var objects = new HeldObjects(httpRequest);
    objects.surely = true;
    objects.path = field.getName();
    objects.noteTheWizard(page);
    var chosen = objects.choiceOf(field, field.getName(), page);
    if (chosen == null) {
      chosen = new Choice(field, field.getName(), false, page);
    }
    if (posted instanceof Map<?, ?> map
        && objects.isToBeFound(chosen, field.getType(), contentOf(held))) {
      return objects.referenceOf(chosen, map, contentOf(held));
    }
    return objects.inPage(field.getGenericType(), posted, held);
  }

  /** Whether it is one with something the user may not write, whose field may have another. */
  private boolean isToBeFound(Choice chosen, Class<?> declared, Object held) {
    if (chosen == null
        || !FieldAccess.isApplicationType(
            isAReference(chosen.field()) ? declared : typeOf(declared, held))) {
      return false;
    }
    var type = typeOf(declared, held);
    return (isAReference(chosen.field())
            ? held != null || chosen.offered()
            : held != null && isNotToldIts(type))
        && FieldAccess.protectsFrom(type, httpRequest);
  }

  /**
   * Whether nothing tells the user which one it is: its id is not theirs to see, or it has none. A
   * wizard draws its steps again and again, each with what was typed before: there, one with no id
   * is the step's.
   */
  private boolean isNotToldIts(Class<?> type) {
    return idOf(type) != null ? !isToldIts(type) : httpRequest.getAttribute(IN_A_WIZARD) == null;
  }

  private static final String IN_A_WIZARD = HeldObjects.class.getName() + ".wizard";

  private void noteTheWizard(Object page) {
    if (page instanceof io.mateu.core.infra.declarative.orchestrators.wizard.Wizard) {
      httpRequest.setAttribute(IN_A_WIZARD, true);
    }
  }

  private static Object contentOf(Object held) {
    return held instanceof Optional<?> optional ? optional.orElse(null) : held;
  }

  /** The class of what is {@code held}, whatever its field declares: an Optional, or any object. */
  private static Class<?> typeOf(Class<?> declared, Object held) {
    return held != null
            && !(held instanceof Enum)
            && !FieldAccess.isApplicationType(declared)
            && FieldAccess.isApplicationType(held.getClass())
        ? io.mateu.core.domain.MadeClasses.real(held.getClass())
        : classOf(declared, held);
  }

  /**
   * Which one a field of a page refers to: the one a save would take. What the page has there may
   * be another by now, so one that is not found stays as it came, with nothing of the one the page
   * has. To a user who is not told its id, it is the page's own when it came as that one is.
   */
  @SuppressWarnings("unchecked")
  private Object referenceOf(Choice chosen, Map<?, ?> posted, Object held) {
    // a page may be filled more than once in a request (a wizard's step is): the second time it
    // already has the one that was found, and what was sent says nothing of that one
    var found = (Map<Object, Object>) httpRequest.getAttribute(FOUND);
    if (found == null) {
      found = new java.util.HashMap<>();
      httpRequest.setAttribute(FOUND, found);
    }
    var asked =
        List.of(chosen.field().getDeclaringClass(), chosen.name(), new LinkedHashMap<>(posted));
    if (!found.containsKey(asked)) {
      var one = foundFor(chosen, posted, held);
      var declared = chosen.field().getType();
      found.put(
          asked,
          one instanceof Map<?, ?> values
                  && !isAReference(chosen.field())
                  && !Optional.class.equals(declared)
                  && !FieldAccess.isApplicationType(declared)
              // its field does not say what it is of
              ? made(typeOf(declared, held), (Map<String, Object>) values)
              : one);
    }
    return found.get(asked) instanceof Map<?, ?> one
        ? new LinkedHashMap<Object, Object>(one)
        : found.get(asked);
  }

  private Object made(Class<?> type, Map<String, Object> values) {
    return FieldAccess.asServer(
        () -> io.mateu.uidl.interfaces.MateuInstanceFactory.newInstance(type, values, httpRequest));
  }

  private static final String FOUND = HeldObjects.class.getName() + ".found";

  @SuppressWarnings("unchecked")
  private Object foundFor(Choice chosen, Map<?, ?> posted, Object held) {
    var name = chosen.field().getName();
    var type = typeOf(chosen.field().getType(), held);
    var stored = saidOf(held);
    var was = new LinkedHashMap<String, Object>();
    if (stored != null) {
      was.put(name, stored);
    }
    var owner = chosen.owner();
    var came = new LinkedHashMap<Object, Object>();
    var sent = asSent(type, name, chosen.name(), posted, came);
    if (sent.get(name) instanceof Map<?, ?> object
        && isAnotherOfPage(type, came.isEmpty() ? object : came, stored, held)) {
      var edited = editedIn(type, name, object, sent, stored);
      if (edited != null) {
        return anotherOfPage(chosen, type, object, edited, sent, stored);
      }
    } else if (held != null && isNotToldIts(type) && sent.get(name) instanceof Map<?, ?> object) {
      // as it is here, however each value of it was written
      var same = new LinkedHashMap<Object, Object>(object);
      same.replaceAll((key, value) -> ((Map<?, ?>) stored).get(key));
      sent.put(name, same);
    }
    if (!isAReference(chosen.field())) {
      var own = new Stored(stored, held);
      var its = object(type, withItsId(type, posted, own, null), own, false, 0);
      var declared = chosen.field().getType();
      return its instanceof Map<?, ?> values && !Optional.class.equals(declared)
          ? asItWas(declared, (Map<String, Object>) values, own)
          : its;
    }
    try {
      var said =
          FlattenedNames.within(
                  owner == null
                      ? chosen.field().getDeclaringClass()
                      : io.mateu.core.domain.MadeClasses.real(owner.getClass()),
                  sent,
                  owner,
                  was,
                  httpRequest)
              .get(name);
      return said == null
          ? null
          : of(chosen.field(), chosen.name(), said, stored, owner, false, httpRequest);
    } catch (NotSaved refused) {
      return asItCame(type, posted, posted, Map.of(), null);
    }
  }

  /** One that is not the page's: the one its list offers, or as it came when it offers none. */
  private Object anotherOfPage(
      Choice chosen,
      Class<?> type,
      Map<?, ?> object,
      Map<String, Object> edited,
      Map<String, Object> sent,
      Object stored) {
    var save = new HeldObjects(httpRequest);
    save.fixes = true;
    save.path = chosen.name();
    save.inPage = true;
    var offered =
        chosen.offered() && !saysNothing(object) ? save.offered(chosen, type, object) : null;
    if (offered != null) {
      return save.asOffered(chosen, type, edited, offered, 0);
    }
    if (save.several && !save.isToldIts(type)) {
      throw new NotSaved(
          io.mateu.core.domain.out.componentmapper.FieldMetadataExtractor.getLabel(
                  chosen.field(), chosen.owner(), httpRequest)
              + " could not be found. Nothing was saved.");
    }
    return asItCame(type, edited, object, inputsOf(chosen.field().getName(), sent), stored);
  }

  /** Whether the object that came is not the one the page has. */
  private boolean isAnotherOfPage(Class<?> type, Map<?, ?> object, Object stored, Object held) {
    if (held == null || !(stored instanceof Map<?, ?> said)) {
      return isNotToldIts(type) || idIn(type, object) != null;
    }
    return isNotToldIts(type)
        ? !cameAsItIs(type, object, new Stored(stored, held))
        : idIn(type, object) != null && !isSameId(type, idIn(type, object), said.get(idOf(type)));
  }

  /**
   * The {@code object} that came in the place of the page's, with what was edited of it: its inputs
   * travel with it. Those that still are of the page's own say nothing of this one, as in a save.
   * Null when an input says that it is yet another.
   */
  @SuppressWarnings("unchecked")
  private Map<String, Object> editedIn(
      Class<?> type, String name, Map<?, ?> object, Map<String, Object> sent, Object stored) {
    var own = stored instanceof Map<?, ?> said ? said : Map.of();
    var typed = new LinkedHashMap<String, Object>();
    var ofThis = false;
    var ofThePages = false;
    for (var entry : sent.entrySet()) {
      if (!entry.getKey().startsWith(name + "-")) {
        continue;
      }
      var path = entry.getKey().substring(name.length() + 1);
      var here = inside(object, path);
      var there = inside(own, path);
      var value = entry.getValue();
      var isHere = isSameValue(type, path, value, here);
      var isThere = isSameValue(type, path, value, there);
      if (path.equals(idOf(type))) {
        if (isNoValue(value)) {
          continue;
        }
        if (!isHere && !isThere) {
          return null;
        }
      }
      ofThis |= isHere && !isThere;
      ofThePages |= isThere && !isHere;
      if (!isHere && !(value instanceof Map<?, ?>)) {
        typed.put(path, value);
      }
    }
    var out = new LinkedHashMap<String, Object>((Map<String, Object>) object);
    if (ofThis || !ofThePages) {
      out.putAll(typed);
    }
    return typed.isEmpty()
        ? out
        : io.mateu.core.infra.reflection.ReflectionInstanceFactory.unflatten(out);
  }

  private static Object inside(Map<?, ?> said, String path) {
    if (said.containsKey(path)) {
      return said.get(path);
    }
    for (var dash = path.indexOf('-'); dash > 0; dash = path.indexOf('-', dash + 1)) {
      if (said.get(path.substring(0, dash)) instanceof Map<?, ?> nested) {
        return inside(nested, path.substring(dash + 1));
      }
    }
    return null;
  }

  private static boolean isNoValue(Object value) {
    return value == null || "".equals(value);
  }

  /** Whether two values of a field are one, once each is what the field is of. */
  private boolean isSameValue(Class<?> type, String path, Object one, Object other) {
    if (isNoValue(one) || isNoValue(other)) {
      return isNoValue(one) && isNoValue(other);
    }
    if (path.equals(idOf(type))) {
      return isSameId(type, one, other);
    }
    if (one.equals(other) || one.toString().equals(other.toString())) {
      return true;
    }
    var first = asRead(type, path, one);
    return first != null && first.equals(asRead(type, path, other));
  }

  private Object asRead(Class<?> type, String path, Object value) {
    try {
      var state =
          io.mateu.core.infra.reflection.ReflectionInstanceFactory.unflatten(Map.of(path, value));
      var made =
          FieldAccess.asServer(
              () ->
                  io.mateu.uidl.interfaces.MateuInstanceFactory.newInstance(
                      type, state, httpRequest));
      var read = saidOf(made) instanceof Map<?, ?> said ? inside(said, path) : null;
      return read instanceof Number number
          ? new java.math.BigDecimal(number.toString()).stripTrailingZeros()
          : read;
    } catch (RuntimeException unreadable) {
      return null;
    }
  }

  /**
   * With nothing of any other, nor what is not the user's to say. What it refers to is still the
   * one that its list offers.
   */
  @SuppressWarnings("unchecked")
  private Map<String, Object> asItCame(
      Class<?> type,
      Map<?, ?> edited,
      Map<?, ?> object,
      Map<String, Object> inputs,
      Object stored) {
    var out =
        new LinkedHashMap<String, Object>(
            FieldAccess.writable(type, (Map<String, Object>) edited, httpRequest));
    for (var field : fieldsOf(type)) {
      var name = field.getName();
      var chosen = choiceOf(field, path + "-" + name, null);
      if (out.get(name) instanceof Map<?, ?>
          && object.get(name) instanceof Map<?, ?> inside
          && isToBeFound(chosen, field.getType(), null)) {
        var own = stored instanceof Map<?, ?> said ? said.get(name) : null;
        var its = new LinkedHashMap<String, Object>();
        inputs.forEach(
            (key, value) -> {
              if (key.startsWith(name + "-")) {
                its.put(key, value);
              }
            });
        var typed = editedIn(field.getType(), name, inside, its, own);
        out.put(
            name,
            anotherOfPage(
                chosen,
                field.getType(),
                inside,
                typed == null ? (Map<String, Object>) inside : typed,
                its,
                own));
      }
    }
    return out;
  }

  /** What was typed in the inputs of the object {@code name}, by their names inside it. */
  private static Map<String, Object> inputsOf(String name, Map<String, Object> sent) {
    var out = new LinkedHashMap<String, Object>();
    sent.forEach(
        (key, value) -> {
          if (key.startsWith(name + "-")) {
            out.put(key.substring(name.length() + 1), value);
          }
        });
    return out;
  }

  /**
   * Whether the {@code object} came as the page has it, in all the user sees of it. A number or a
   * date may be written in more than one way: they are compared as what their fields are of.
   */
  private boolean cameAsItIs(Class<?> type, Map<?, ?> object, Stored own) {
    if (!(own.said() instanceof Map<?, ?> said)) {
      return false;
    }
    var came = new LinkedHashMap<String, Object>();
    object.forEach((key, value) -> came.put(String.valueOf(key), isNoValue(value) ? null : value));
    for (var field : fieldsOf(type)) {
      var here = said.get(field.getName());
      if (here != null
          && !"".equals(here)
          && came.get(field.getName()) == null
          && !ClientWritableFields.neverTravels(field)
          && mayRead(type, own, field)) {
        return false;
      }
    }
    var known = new Stored(withNoBlanks(said), own.object());
    if (saysTheSame(type, came, known)) {
      return true;
    }
    var read = readAs(type, came);
    return read != null
        && read.keySet()
            .containsAll(came.keySet().stream().filter(key -> came.get(key) != null).toList())
        && saysTheSame(type, read, known);
  }

  /** The values of an object as those of its class are, or null when they can't be. */
  private Map<Object, Object> readAs(Class<?> type, Map<?, ?> came) {
    var values = new LinkedHashMap<String, Object>();
    came.forEach((key, value) -> values.put(String.valueOf(key), isNoValue(value) ? null : value));
    try {
      var made =
          FieldAccess.asServer(
              () ->
                  io.mateu.uidl.interfaces.MateuInstanceFactory.newInstance(
                      type, values, httpRequest));
      var read = withNoBlanks((Map<?, ?>) saidOf(made));
      read.keySet().retainAll(values.keySet());
      return read;
    } catch (RuntimeException unreadable) {
      return null;
    }
  }

  /** The {@code posted} that is as the page has it, however each value of it was written. */
  private static Map<?, ?> asSaid(Map<?, ?> posted, Object said) {
    var out = new LinkedHashMap<Object, Object>(posted);
    if (said instanceof Map<?, ?> own) {
      out.replaceAll((key, value) -> own.containsKey(key) ? own.get(key) : value);
    }
    return out;
  }

  private static Map<Object, Object> withNoBlanks(Map<?, ?> said) {
    var out = new LinkedHashMap<Object, Object>(said);
    out.replaceAll((key, value) -> "".equals(value) ? null : value);
    return out;
  }

  /**
   * {@code posted} as the request says it: the object, and apart what was typed in its inputs.
   * {@code path}: the name the field has in the form. {@code came}: takes the object with all that
   * was sent of it, also what is not the user's to change. It only serves to tell which one it is.
   */
  @SuppressWarnings("unchecked")
  private Map<String, Object> asSent(
      Class<?> type, String name, String path, Map<?, ?> posted, Map<Object, Object> came) {
    var action = httpRequest.runActionRq();
    var states = new ArrayList<Map<?, ?>>();
    if (action != null && action.componentState() != null) {
      states.add(action.componentState());
    }
    if (action != null
        && action.parameters() != null
        && action.parameters().get("initiatorState") instanceof Map<?, ?> form) {
      states.add(form);
    }
    for (var state : states) {
      var out = new LinkedHashMap<String, Object>();
      var raw = new LinkedHashMap<Object, Object>();
      sentIn(state, name, path, posted, out, raw);
      if (out.get(name) instanceof Map<?, ?> object) {
        out.put(name, FieldAccess.writable(type, (Map<String, Object>) object, httpRequest));
      }
      out.keySet()
          .removeIf(
              key -> !key.equals(name) && !isWritable(type, key.substring(name.length() + 1)));
      var whole = io.mateu.core.infra.reflection.ReflectionInstanceFactory.unflatten(out).get(name);
      if (posted.equals(whole)
          || FieldAccess.writable(type, (Map<String, Object>) posted, httpRequest).equals(whole)
          || (posted.isEmpty() && whole == null && out.containsKey(name))) {
        came.putAll(raw);
        return out;
      }
    }
    // not all of it is the user's to say
    var out = new LinkedHashMap<String, Object>();
    out.put(name, posted);
    return out;
  }

  private boolean isWritable(Class<?> type, String path) {
    var asked =
        io.mateu.core.infra.reflection.ReflectionInstanceFactory.unflatten(
            new LinkedHashMap<>(Map.of(path, "x")));
    return inside(FieldAccess.writable(type, asked, httpRequest), path) != null;
  }

  private static Map<Object, Object> copyOf(Map<?, ?> map) {
    var out = new LinkedHashMap<Object, Object>(map);
    out.replaceAll((key, value) -> value instanceof Map<?, ?> inside ? copyOf(inside) : value);
    return out;
  }

  private static void sentIn(
      Map<?, ?> state,
      String name,
      String path,
      Map<?, ?> posted,
      Map<String, Object> out,
      Map<Object, Object> raw) {
    state.forEach(
        (one, value) -> {
          var key = String.valueOf(one);
          if (key.equals(path)) {
            var object = value instanceof Map<?, ?> map ? copyOf(map) : null;
            if (object != null) {
              raw.putAll(copyOf(object)); // what is typed is put in the other one
              object.keySet().removeIf(inside -> !posted.containsKey(inside));
            }
            out.put(name, object);
          } else if (key.startsWith(path + "-")) {
            var rest = key.substring(path.length() + 1);
            if (posted.containsKey(rest.split("-", 2)[0])) {
              out.put(name + "-" + rest, value);
            }
          } else if (path.startsWith(key + "-") && value instanceof Map<?, ?> around) {
            sentIn(around, name, path.substring(key.length() + 1), posted, out, raw);
          }
        });
  }

  /** As the one above, for what is {@code held} there. */
  public static Object ofPage(Type type, Object posted, Object held, HttpRequest httpRequest) {
    var objects = new HeldObjects(httpRequest);
    objects.surely = true;
    httpRequest.setAttribute(IN_A_WIZARD, true); // only its steps are made this way
    return objects.inPage(type, posted, held);
  }

  private Object inPage(Type type, Object posted, Object held) {
    if (held == null || !(posted instanceof Map<?, ?> || posted instanceof List<?>)) {
      return posted;
    }
    var stored = new Stored(saidOf(held), held);
    return protects(type, stored) ? value(type, posted, stored, 0) : posted;
  }

  private static Object saidOf(Object held) {
    if (held instanceof Optional<?> optional) {
      return saidOf(optional.orElse(null));
    }
    if (held instanceof java.util.Collection<?> all) {
      return all.stream().map(HeldObjects::saidOf).collect(ArrayList::new, List::add, List::addAll);
    }
    if (held instanceof Map<?, ?> map) {
      var out = new LinkedHashMap<Object, Object>(map);
      out.replaceAll((key, value) -> saidOf(value));
      return out;
    }
    return held != null && FieldAccess.isApplicationType(held.getClass()) && !(held instanceof Enum)
        ? io.mateu.core.infra.declarative.FormViewModel.toMap(held)
        : held;
  }

  /** Whether only what is surely the same object keeps what is its own (see {@link #ofPage}). */
  private boolean surely;

  private boolean isAnother(Class<?> declared, Map<?, ?> posted, Stored stored) {
    var id = declared == null ? null : idOf(declared);
    return id != null
        && posted.get(id) != null
        && stored.said() instanceof Map<?, ?> said
        && !isSameId(declared, posted.get(id), said.get(id));
  }

  /** What was sent for the value of a map that is being looked at, also what is not to change. */
  private Object cameHere;

  /** What was sent for the field {@code name} of the form. */
  private Object cameAt(String name) {
    var action = httpRequest.runActionRq();
    if (action == null) {
      return null;
    }
    var here = action.componentState() == null ? null : inside(action.componentState(), name);
    return here == null
            && action.parameters() != null
            && action.parameters().get("initiatorState") instanceof Map<?, ?> form
        ? inside(form, name)
        : here;
  }

  @SuppressWarnings("unchecked")
  private Object value(Type type, Object posted, Stored stored, int depth) {
    var raw = rawOf(type);
    if (raw == null || depth > MAX_DEPTH) {
      return posted;
    }
    if (posted instanceof Map<?, ?> map) {
      if (Map.class.isAssignableFrom(raw)) {
        var out = new LinkedHashMap<Object, Object>(map);
        var whole = surely && cameAt(path) instanceof Map<?, ?> all ? all : null;
        out.replaceAll(
            (key, value) -> {
              cameHere = whole == null ? null : whole.get(key);
              return value(argumentOf(type, 1), value, underKey(stored, key), depth + 1);
            });
        cameHere = null;
        return out;
      }
      var object =
          stored.object() instanceof Optional<?> optional
              ? new Stored(stored.said(), optional.orElse(null))
              : stored;
      var declared = Optional.class.equals(raw) ? rawOf(argumentOf(type, 0)) : raw;
      if (surely) {
        var reference = choice;
        choice = null;
        var came = cameHere instanceof Map<?, ?> all ? all : map;
        cameHere = null;
        if ((!Optional.class.equals(raw) || (reference != null && !isAReference(reference.field())))
            && isToBeFound(reference, declared, object.object())) {
          return referenceOf(reference, map, object.object());
        }
        var held = typeOf(declared, object.object());
        if (object.object() != null
            && FieldAccess.isApplicationType(held)
            && isNotToldIts(held)
            && FieldAccess.protectsFrom(held, httpRequest)) {
          if (!cameAsItIs(held, came, object)) {
            var other = asItCame(held, map, map, Map.of(), null);
            return FieldAccess.isApplicationType(declared) ? other : made(held, other);
          }
          var same = asSaid(map, object.said());
          return object(declared, withItsId(held, same, object, null), object, false, depth);
        }
        return idIn(declared, map) != null && isAnother(declared, map, object)
            ? object(declared, map, Stored.NONE, false, depth)
            : object(declared, withItsId(declared, map, object, null), object, false, depth);
      }
      var chosen = choice;
      choice = null;
      if (fixes
          && map instanceof FlattenedNames.Unnamed sent
          && !saysTheSame(declared, sent.asSent, object)) {

        return another(chosen, declared, sent.asSent, true, depth);
      }
      if (!fixes
          || map instanceof FlattenedNames.EditedValue
          || is(declared, map, object, chosen)) {
        var all = withAllItHas(declared, map, object, chosen);
        return object(declared, withItsId(declared, all, object, chosen), object, false, depth);
      }
      return another(chosen, declared, map, object.object() != null, depth);
    }
    if (posted instanceof List<?> list) {
      var element = raw.isArray() ? raw.getComponentType() : argumentOf(type, 0);
      return list(element, list, rowsOf(stored), depth);
    }
    return posted;
  }

  /** One that says, by its id, that it is the stored one: what it does not say is as it was. */
  private Map<?, ?> withAllItHas(
      Class<?> declared, Map<?, ?> posted, Stored stored, Choice chosen) {
    if (!fixes
        || chosen == null
        || posted instanceof FlattenedNames.EditedValue
        || stored.object() == null
        || !(stored.said() instanceof Map<?, ?> said)
        || idIn(declared, posted) == null) {
      return posted;
    }
    var all = new LinkedHashMap<Object, Object>(said);
    all.putAll(posted);
    return all;
  }

  /**
   * The stored one, with its id as it is stored: another way to write it is the same one, and with
   * none it would have what is kept from the user and nothing that says whose it is.
   */
  private Map<?, ?> withItsId(Class<?> declared, Map<?, ?> posted, Stored stored, Choice chosen) {
    var id = declared == null ? null : idOf(declared);
    var had = id != null && stored.said() instanceof Map<?, ?> said ? said.get(id) : null;
    if (had == null
        || stored.object() == null
        || had.equals(posted.get(id))
        || (idIn(declared, posted) == null
            ? chosen != null
                || !(FieldAccess.protectsFrom(declared, httpRequest) || fixesSome(declared))
            : !isSameId(declared, posted.get(id), had))) {
      return posted;
    }
    var all = new LinkedHashMap<Object, Object>(posted);
    all.put(id, had);
    return all;
  }

  /** {@code posted} over {@code stored}; {@code offered}: it is not the record's, and exists. */
  @SuppressWarnings("unchecked")
  private Object object(
      Class<?> declared, Map<?, ?> posted, Stored stored, boolean offered, int depth) {
    var before = creation;
    creation = before && !offered;
    try {
      return asItWas(
          declared,
          object(declared, (Map<String, Object>) posted, stored, List.of(), true, depth),
          stored);
    } finally {
      creation = before;
    }
  }

  // ── one chosen in the place of another ─────────────────────────────────────────────────────

  /**
   * A field that says which object, among those there are, and its full name. {@code offered}: the
   * user chooses it from a list ({@code @Lookup}); else it is a relation of the database's. {@code
   * owner}: the object that has it, when it is at hand.
   */
  private record Choice(Field field, String name, boolean offered, Object owner) {}

  /** Of the field whose value is being looked at, until its object is. */
  private Choice choice;

  /** The name of that field in the form. */
  private String path = "";

  private Choice choiceOf(Field field, String name, Object owner) {
    return MetaAnnotations.isPresent(field, io.mateu.uidl.annotations.Lookup.class)
        ? new Choice(field, name, true, owner)
        : isRelation(field) ? new Choice(field, name, false, owner) : null;
  }

  /** By name: Mateu does not depend on the persistence API. The lines of a list are its owner's. */
  static boolean isRelation(Field field) {
    return java.util.Arrays.stream(field.getAnnotations())
        .map(one -> one.annotationType().getName())
        .anyMatch(
            name ->
                (name.startsWith("jakarta.persistence.") || name.startsWith("javax.persistence."))
                    && (name.endsWith(".ManyToOne")
                        || name.endsWith(".OneToOne")
                        || name.endsWith(".ManyToMany")));
  }

  /** Whether the store writes, with the record, the object that is there already. */
  static boolean writesOver(Field field) {
    return cascades(field, List.of("ALL", "MERGE"));
  }

  /** Whether the store makes, with the record, an object that is new. */
  static boolean creates(Field field) {
    return cascades(field, List.of("ALL", "MERGE", "PERSIST"));
  }

  private static boolean cascades(Field field, List<String> which) {
    return java.util.Arrays.stream(field.getAnnotations())
        .filter(one -> one.annotationType().getName().contains(".persistence."))
        .anyMatch(
            relation -> {
              try {
                var all =
                    (Object[]) relation.annotationType().getMethod("cascade").invoke(relation);
                return java.util.Arrays.stream(all).map(String::valueOf).anyMatch(which::contains);
              } catch (ReflectiveOperationException | ClassCastException none) {
                return false; // it has nothing to say of it
              }
            });
  }

  /** Whether the field says which object, of those there are. */
  static boolean isAReference(Field field) {
    return isRelation(field)
        || MetaAnnotations.isPresent(field, io.mateu.uidl.annotations.Lookup.class);
  }

  /** Whether the user is told the {@code id} of an object of the {@code type}. */
  static boolean isTold(Class<?> type, String id, HttpRequest httpRequest) {
    return fieldsOf(type).stream()
        .filter(field -> field.getName().equals(id))
        .anyMatch(
            field ->
                !ClientWritableFields.neverTravels(field) // one that is only not drawn does
                    && FieldAccess.mayRead(type, field, httpRequest));
  }

  /** The field that says which object it is: Mateu's, or the one its persistence mapping names. */
  static String idOf(Class<?> type) {
    var declared = ClientWritableFields.declaredIdOf(type);
    return declared != null
        ? declared
        : fieldsOf(type).stream()
            .filter(field -> marks(field, "Id", "EmbeddedId"))
            .map(Field::getName)
            .findFirst()
            .orElse(null);
  }

  /**
   * Whether something says that the object of {@code field} is a record of its own, that others may
   * have too. With nothing that does, it is a value of the record that has it, and its {@code id}
   * is one more field.
   */
  static boolean isARecord(Field field, Class<?> type) {
    return isRelation(field)
        || MetaAnnotations.isPresent(field, io.mateu.uidl.annotations.Lookup.class)
        || marks(field, "DBRef", "DocumentReference")
        || marks(type, "Entity", "Document", "MappedSuperclass")
        || fieldsOf(type).stream()
            .anyMatch(one -> marks(one, "Id", "EmbeddedId", "PrimaryKey", "GeneratedValue"));
  }

  /** By name: Mateu depends on no persistence library. */
  private static boolean marks(java.lang.reflect.AnnotatedElement element, String... names) {
    return java.util.Arrays.stream(element.getAnnotations())
        .map(one -> one.annotationType().getSimpleName())
        .anyMatch(List.of(names)::contains);
  }

  /** Whether two ids of a {@code type} are one, once each is what its field is of. */
  static boolean isSameId(Class<?> type, Object one, Object other) {
    if (one == null || other == null) {
      return false;
    }
    if (one instanceof Map<?, ?> some && saidOf(other) instanceof Map<?, ?> others) {
      return some.keySet().equals(others.keySet())
          && some.entrySet().stream()
              .allMatch(
                  part ->
                      Objects.equals(
                          String.valueOf(part.getValue()),
                          String.valueOf(others.get(part.getKey()))));
    }
    var text = one.toString();
    if (text.equals(other.toString())) {
      return true;
    }
    var id = idOf(type);
    var of =
        fieldsOf(type).stream()
            .filter(field -> field.getName().equals(id))
            .<Class<?>>map(Field::getType)
            .findFirst()
            .orElse(null);
    try {
      if (of == java.util.UUID.class) {
        return java.util
            .UUID
            .fromString(text.trim())
            .equals(java.util.UUID.fromString(other.toString()));
      }
      return of != null
          && (Number.class.isAssignableFrom(of) || (of.isPrimitive() && of != char.class))
          && text.length() < 64
          && new java.math.BigDecimal(text.trim())
                  .compareTo(new java.math.BigDecimal(other.toString()))
              == 0;
    } catch (IllegalArgumentException notOne) {
      return false; // one that says none there may be is of another
    }
  }

  /** What {@code posted} says its id is, or null: a new one of the database's has none, or 0. */
  private static Object idIn(Class<?> declared, Map<?, ?> posted) {
    var id = idOf(declared);
    var said = id == null ? null : posted.get(id);
    return said == null || said.toString().isBlank() || said.toString().equals("0") ? null : said;
  }

  /**
   * Whether {@code posted} is the {@code stored} one: it says its id or, with none, the same. The
   * id says which one it is, though no form lets anybody edit it: with another, it is another.
   */
  private boolean is(Class<?> declared, Map<?, ?> posted, Stored stored, Choice choice) {
    var chosen = choice != null && choice.offered();
    if (!FieldAccess.isApplicationType(declared)) {
      return true;
    }
    if (stored.object() == null) {
      // a new one, that nobody looks for: with no id it is none of those there are
      return idIn(declared, posted) == null
          && (!chosen
              || saysNothing(posted)
              || (idOf(declared) != null && isTold(declared, idOf(declared), httpRequest)));
    }
    var id = idOf(declared);
    if (id == null) {
      return !chosen || saysTheSame(declared, posted, stored);
    }
    if (choice != null
        && idIn(declared, posted) == null
        && idIn(declared, stored.said() instanceof Map<?, ?> said ? said : Map.of()) != null
        && isTold(declared, id, httpRequest)) {
      return false; // its user is told the id, and does not say it: it is a new one
    }
    if (!isAnother(declared, posted, stored) || (!chosen && idIn(declared, posted) == null)) {
      return true;
    }
    // one that others may edit, and this user may not, says nothing, but for what they choose
    return !chosen
        && fieldsOf(declared).stream()
            .filter(field -> field.getName().equals(id))
            .anyMatch(field -> !mayWrite(declared, List.of(stored), field));
  }

  /** Whether the user is told which one an object of the {@code type} is. */
  private boolean isToldIts(Class<?> type) {
    var id = idOf(type);
    return id != null && isTold(type, id, httpRequest);
  }

  private static boolean saysNothing(Map<?, ?> posted) {
    return posted.values().stream().allMatch(one -> one == null || one.toString().isBlank());
  }

  private boolean saysTheSame(Class<?> declared, Map<?, ?> posted, Stored stored) {
    return stored.said() instanceof Map<?, ?> said
        && fieldsOf(declared).stream()
            .filter(field -> posted.containsKey(field.getName()))
            .filter(field -> mayRead(declared, stored, field))
            .allMatch(
                field ->
                    Objects.equals(
                        seen(field.getGenericType(), posted.get(field.getName()), null, 0),
                        seen(
                            field.getGenericType(),
                            said.get(field.getName()),
                            FieldAccess.valueIn(field, stored.object()),
                            0)));
  }

  /**
   * {@code posted}, which is not the object the record had: nothing of that one is in it. What the
   * user may not see or change of it is as the server has it among those it offers; when it is not
   * there, it is not saved, as nothing says what it should be. {@code instead}: of one the record
   * had. With none, and nothing that says it is one of those there are, it is a new one.
   */
  private Object another(
      Choice chosen, Class<?> declared, Map<?, ?> posted, boolean instead, int depth) {
    var kept = FieldAccess.protectsFrom(declared, httpRequest);
    var written = posted instanceof FlattenedNames.WrittenId;
    // the list is asked first, whatever the client says of it
    // but for one that says no id, though it has one: it is none of the list's
    var listed =
        written
            || (chosen != null
                && chosen.offered()
                && (idIn(declared, posted) != null
                    || (!isToldIts(declared) && !saysNothing(posted))));
    if (!kept && !listed && !fixesSome(declared)) {
      return object(declared, posted, Stored.NONE, false, depth);
    }
    var offered = listed ? offered(chosen, declared, posted) : null;
    if (offered != null) {
      // and so is what the client does not say of it
      return asOffered(chosen, declared, posted, offered, depth);
    }
    var isNew = !instead && idOf(declared) != null && idIn(declared, posted) == null;
    if (written || (kept && !isNew && (instead || chosen != null))) {
      throw new NotSaved(
          chosen != null && chosen.offered()
              ? label + " could not be found. Nothing was saved."
              : label + " can't be changed here, because it has data that you can't see.");
    }
    var before = fixes;
    fixes = false; // as it came: nothing here knows what it says
    try {
      return object(declared, posted, Stored.NONE, false, depth);
    } finally {
      fixes = before;
    }
  }

  private Object asOffered(
      Choice chosen, Class<?> declared, Map<?, ?> posted, Stored offered, int depth) {
    var all = new LinkedHashMap<Object, Object>();
    if (offered.said() instanceof Map<?, ?> said) {
      all.putAll(said);
    }
    all.putAll(posted);
    return object(declared, withItsId(declared, all, offered, chosen), offered, true, depth);
  }

  /** Whether it is of a page, where more than one that says the same is never taken for one. */
  private boolean inPage;

  /** Whether more than one of those offered says what was sent. */
  private boolean several;

  private static final int OFFERED_AT_ONCE = 100;
  private static final int OFFERED_PAGES = 10;

  /** The one the user chose, as whoever offers it to them has it, or null. */
  private Stored offered(Choice chosen, Class<?> declared, Map<?, ?> posted) {
    var supplier =
        LookupSupplierResolver.getLookupOptionsSupplier(
            chosen.owner() instanceof io.mateu.uidl.interfaces.LookupOptionsSupplier page
                ? page
                : httpRequest.getAttribute(io.mateu.core.domain.RoutedView.ATTRIBUTE),
            chosen.field());
    if (supplier == null) {
      return null;
    }
    // by what it says first, as the user looked for it, and then among all of them
    var texts = new LinkedHashSet<String>();
    posted.values().stream()
        .filter(value -> value instanceof String text && !text.isBlank())
        .limit(3)
        .forEach(value -> texts.add(value.toString().toLowerCase()));
    texts.add("");
    var byWhatItSays = (inPage || idOf(declared) != null) && idIn(declared, posted) == null;
    Stored only = null;
    for (var text : byWhatItSays ? List.of("") : texts) {
      for (int page = 0; page < (text.isEmpty() ? OFFERED_PAGES : 1); page++) {
        var found =
            supplier.search(
                chosen.name(),
                text,
                new io.mateu.uidl.data.Pageable(page, OFFERED_AT_ONCE, List.of()),
                httpRequest);
        if (found == null || found.page() == null || found.page().content() == null) {
          break;
        }
        for (var option : found.page().content()) {
          var value = option == null ? null : option.value();
          if (declared.isInstance(value)) {
            var one = new Stored(saidOf(value), value);
            if (byWhatItSays && saysTheSame(declared, posted, one)) {
              if (only != null) {
                several = true;
                return null; // nothing says which of them
              }
              only = one;
            } else if (!byWhatItSays && is(declared, posted, one, chosen)) {
              return one;
            }
          }
        }
        if ((page + 1L) * OFFERED_AT_ONCE >= found.page().totalElements()) {
          break;
        }
      }
    }
    return only;
  }

  /**
   * The class of the rows, all of one, when the {@code declared} one has nothing to tell them by.
   */
  private static Class<?> realOf(Class<?> declared, List<Stored> stored) {
    if (declared == null || !(Object.class.equals(declared) || declared.isInterface())) {
      return declared;
    }
    var classes =
        stored.stream()
            .map(Stored::object)
            .map(one -> one == null ? null : typeOf(declared, one))
            .distinct()
            .toList();
    return classes.size() == 1
            && classes.get(0) != null
            && FieldAccess.isApplicationType(classes.get(0))
        ? classes.get(0)
        : declared;
  }

  /** Whether the rows are of more than one class, in a list that says nothing of what they are. */
  private static boolean areOfSeveral(Class<?> declared, List<Stored> stored) {
    if (declared == null || !(Object.class.equals(declared) || declared.isInterface())) {
      return false;
    }
    var objects = stored.stream().map(Stored::object).filter(Objects::nonNull).toList();
    return objects.stream().anyMatch(HeldObjects::isAnObject)
        && objects.stream().map(one -> typeOf(declared, one)).distinct().count() > 1;
  }

  private static boolean isAnObject(Object one) {
    return one != null
        && !(one instanceof Enum)
        && FieldAccess.isApplicationType(io.mateu.core.domain.MadeClasses.real(one.getClass()));
  }

  /**
   * Whether the rows are the same ones in their places, at most one of them edited: two that
   * changed places are two that differ. Of any other change nothing says which row is which.
   */
  private boolean areInTheirPlaces(List<?> posted, List<Stored> stored) {
    if (posted.size() != stored.size()) {
      return false;
    }
    var edited = 0;
    for (int i = 0; i < posted.size(); i++) {
      var number = posted.get(i) instanceof Map<?, ?> row ? row.get("_rowNumber") : null;
      if ((number != null && !number.toString().trim().equals(String.valueOf(i)))
          || !canBe(posted.get(i), stored.get(i))
          || (!isAs(posted.get(i), stored.get(i)) && ++edited > 1)) {
        return false;
      }
    }
    return true;
  }

  /** The rows as they came, with nothing of the stored ones nor what is not the user's to say. */
  @SuppressWarnings("unchecked")
  private List<Object> asTheyCame(List<?> posted, List<Stored> stored) {
    var types =
        stored.stream()
            .map(Stored::object)
            .filter(HeldObjects::isAnObject)
            .map(one -> typeOf(Object.class, one))
            .distinct()
            .toList();
    var out = new ArrayList<Object>(posted.size());
    for (var one : posted) {
      Object row = one;
      for (var type : types) {
        if (row instanceof Map<?, ?> map) {
          row = FieldAccess.writable(type, (Map<String, Object>) map, httpRequest);
        }
      }
      out.add(row);
    }
    return out;
  }

  /** Whether what was {@code posted} has the fields of the {@code stored} one, and no other. */
  private boolean canBe(Object posted, Stored stored) {
    if (!isAnObject(stored.object())) {
      return posted instanceof Map<?, ?> == stored.said() instanceof Map<?, ?>;
    }
    if (!(posted instanceof Map<?, ?> row) || !(stored.said() instanceof Map<?, ?> said)) {
      return false;
    }
    var type = typeOf(Object.class, stored.object());
    var fields = fieldsOf(type);
    var names = fields.stream().map(Field::getName).toList();
    return row.keySet().stream()
            .map(String::valueOf)
            .allMatch(key -> key.startsWith("_") || names.contains(key.split("-", 2)[0]))
        && fields.stream()
            .filter(field -> !ClientWritableFields.neverTravels(field))
            .filter(field -> mayRead(type, stored, field))
            .filter(field -> mayWrite(type, List.of(stored), field)) // else it is taken out before
            .filter(field -> said.get(field.getName()) != null)
            .allMatch(field -> row.containsKey(field.getName()));
  }

  private boolean isAs(Object posted, Stored stored) {
    if (!isAnObject(stored.object())) {
      return Objects.equals(posted, stored.said());
    }
    var type = typeOf(Object.class, stored.object());
    var row = withNoBlanks((Map<?, ?>) posted);
    var known = new Stored(withNoBlanks((Map<?, ?>) stored.said()), stored.object());
    if (saysTheSame(type, row, known)) {
      return true;
    }
    // a number or a date may be written in more than one way
    row.keySet().removeIf(key -> String.valueOf(key).startsWith("_"));
    var read = readAs(type, row);
    return read != null
        && row.entrySet().stream()
            .allMatch(one -> one.getValue() == null || read.get(one.getKey()) != null)
        && saysTheSame(type, read, known);
  }

  private List<Object> list(Type element, List<?> posted, List<Stored> stored, int depth) {
    var type = rawOf(element);
    var chosen = choice;
    choice = null;
    var out = new ArrayList<Object>(posted.size());
    var real = surely ? type : realOf(type, stored);
    var several = areOfSeveral(type, stored);
    if (several && !areInTheirPlaces(posted, stored)) {
      if (surely) {
        return asTheyCame(posted, stored);
      }
      throw untold();
    }
    if (!FieldAccess.isApplicationType(real)) {
      // a list of lists has nothing to tell an inner one by but its place
      if (!stored.isEmpty()
          && posted.size() != stored.size()
          && !surely
          && stored.stream().anyMatch(one -> protects(element, one))) {
        throw untold();
      }
      // also what is not the user's to change tells whether it is the same one
      var came =
          surely && cameAt(path) instanceof List<?> all && all.size() == posted.size() ? all : null;
      for (int i = 0; i < posted.size(); i++) {
        cameHere = came == null ? null : came.get(i);
        out.add(
            value(
                element,
                posted.get(i),
                i < stored.size() ? stored.get(i) : Stored.NONE,
                depth + 1));
      }
      cameHere = null;
      return out;
    }
    // one of a class that extends the declared one: the form does not say which, nor what is its
    // own
    var mixed = stored.stream().anyMatch(one -> classOf(type, one) != type);
    var fixed = fixes && fixesSome(real);
    if (!mixed && !fixed && !isGuarded(type, stored)) {
      out.addAll(posted);
      return out;
    }
    var rows = new Rows(real, type, posted, stored);
    var of =
        several && !surely
            ? stored.toArray(new Stored[0])
            : surely
                ? toldOfPage(type, posted, stored)
                : mixed || protectsFrom(type, stored) || rows.idOf() != null
                    ? rows.told()
                    : fixed ? rows.toldOfFixed() : inOrder(posted, stored);
    for (int i = 0; i < posted.size(); i++) {
      // one of those there are: its id says which, wherever it is in the list
      if (fixes
          && chosen != null
          && posted.get(i) instanceof Map<?, ?> row
          && (chosen.offered() ? of[i] == null : idIn(type, row) != null)
          && (of[i] == null || isAnother(type, row, of[i]))) {
        out.add(another(chosen, type, asRow(row), false, depth + 1));
        continue;
      }
      if (real != type && of[i] == null && posted.get(i) instanceof Map<?, ?> row) {
        // a new one is of the class of the others: the declared one says nothing of it
        out.add(made(real, object(real, asRow(row), Stored.NONE, stored, false, depth + 1)));
        continue;
      }
      out.add(
          posted.get(i) instanceof Map<?, ?> row
              ? asItWas(
                  type,
                  object(
                      type,
                      asRow(
                          of[i] == null || idIn(type, row) == null
                              ? of[i] != null && surely && isNotToldIts(type)
                                  ? withItsId(type, asSaid(row, of[i].said()), of[i], null)
                                  : row
                              : withItsId(type, row, of[i], chosen)),
                      of[i] == null ? Stored.NONE : of[i],
                      stored,
                      of[i] != null,
                      depth + 1),
                  of[i])
              : posted.get(i));
    }
    return out;
  }

  /**
   * {@code posted} as an object of {@code type}: what the caller may not write of it, by its class
   * or by the one of the object {@code stored}, as stored, else left to the class. {@code others}:
   * the stored ones of its list, for one that is new. {@code edited}: whether its form is one to
   * edit, as a record's is for all it has, and not one to create, as that of a new row.
   */
  private Map<String, Object> object(
      Class<?> declared,
      Map<String, Object> posted,
      Stored stored,
      List<Stored> others,
      boolean edited,
      int depth) {
    var type = classOf(declared, stored);
    if (!FieldAccess.isApplicationType(type)) {
      return posted;
    }
    var all = stored == Stored.NONE ? others : List.of(stored);
    if (stored.object() == null && !isGuarded(type, all) && !(fixes && fixesSome(type))) {
      return posted;
    }
    var said = stored.said() instanceof Map<?, ?> map ? map : null;
    var out = new LinkedHashMap<>(FieldAccess.writable(type, posted, httpRequest));
    for (var field : fieldsOf(type)) {
      var name = field.getName();
      if (!mayWrite(type, all, field) || isFixed(type, field, edited)) {
        if (said != null && (said.containsKey(name) || isStoredEmpty(field, stored.object()))) {
          out.put(name, said.get(name));
        } else {
          out.remove(name);
        }
        out.keySet().removeIf(key -> key.startsWith(name + "-"));
      } else if (posted.get(name) != null) {
        var before = path;
        path = before.isEmpty() ? name : before + "-" + name;
        choice = choiceOf(field, path, stored.object());
        if (surely
            && choice == null
            && FieldAccess.isApplicationType(
                typeOf(field.getType(), contentOf(FieldAccess.valueIn(field, stored.object()))))) {
          choice = new Choice(field, path, false, stored.object());
        }
        out.put(
            name,
            value(
                field.getGenericType(),
                posted.get(name),
                new Stored(
                    said == null ? null : said.get(name),
                    FieldAccess.valueIn(field, stored.object())),
                depth + 1));
        choice = null;
        path = before;
      } else if (!posted.containsKey(name) && isStoredEmpty(field, stored.object())) {
        out.put(name, null);
      }
    }
    return out;
  }

  /**
   * The class a stored object is of, which may extend the {@code declared} one: not the one a
   * container or a persistence library made of it.
   */
  private static Class<?> classOf(Class<?> declared, Stored stored) {
    return stored == null ? declared : classOf(declared, stored.object());
  }

  static Class<?> classOf(Class<?> declared, Object stored) {
    if (declared == null || !declared.isInstance(stored)) {
      return declared;
    }
    var type = io.mateu.core.domain.MadeClasses.real(stored.getClass());
    return declared.isAssignableFrom(type) ? type : declared;
  }

  /**
   * {@code state} as it is, or made an object of the class the stored one is of: the field declares
   * only the class above it, and what is its own would be lost.
   */
  private Object asItWas(Class<?> declared, Map<String, Object> state, Stored stored) {
    var type = classOf(declared, stored);
    if (type == null || type == declared) {
      return state;
    }
    var all = new LinkedHashMap<String, Object>();
    if (stored.said() instanceof Map<?, ?> said) {
      said.forEach((name, value) -> all.put(String.valueOf(name), value));
    }
    all.putAll(state);
    return FieldAccess.asServer(
        () -> io.mateu.uidl.interfaces.MateuInstanceFactory.newInstance(type, all, httpRequest));
  }

  /**
   * Whether the stored object has nothing in the field: its state does not say so, and what is made
   * of it would have the class's default instead.
   */
  static boolean isStoredEmpty(Field field, Object stored) {
    return stored != null
        && field.getDeclaringClass().isInstance(stored)
        && !field.getType().isPrimitive()
        && FieldAccess.valueIn(field, stored) == null;
  }

  // ── what the form gives nobody to edit ─────────────────────────────────────────────────────

  /** Whether it is a record's save, and what is fixed for everybody is not the client's to say. */
  private boolean fixes;

  /** Whether the record is a new one: so is what it has. */
  private boolean creation;

  /**
   * Whether the form lets nobody edit {@code field} of an object of the record, or of a row of it:
   * the rule of the record's own fields ({@link ClientWritableFields}). {@code edited}: in a form
   * to edit it, and not to create it.
   */
  private boolean isFixed(Class<?> type, Field field, boolean edited) {
    if (!fixes
        || MetaAnnotations.isPresent(field, io.mateu.uidl.annotations.Version.class)
        || OptimisticLock.isStoreManaged(field)) {
      return false;
    }
    if (isFixedAlways(type, field)) {
      return true;
    }
    return edited && !creation
        ? MetaAnnotations.isPresent(field, io.mateu.uidl.annotations.HiddenInEditor.class)
            || MetaAnnotations.isPresent(field, io.mateu.uidl.annotations.GeneratedValue.class)
            || MetaAnnotations.isPresent(
                field, io.mateu.uidl.annotations.EditableOnlyWhenCreating.class)
        : MetaAnnotations.isPresent(field, io.mateu.uidl.annotations.HiddenInCreate.class);
  }

  private static boolean isFixedAlways(Class<?> type, Field field) {
    return MetaAnnotations.isPresent(type, io.mateu.uidl.annotations.ReadOnly.class)
        || MetaAnnotations.isPresent(field, io.mateu.uidl.annotations.ReadOnly.class)
        || ClientWritableFields.unconditionallyHidden(field)
        || ClientWritableFields.neverTravels(field)
        // no form asks for it, and with another's the store would write over that one
        || io.mateu.core.domain.out.componentmapper.TechnicalId.isGeneratedByTheDatabase(field);
  }

  private static boolean fixesSome(Class<?> type) {
    return type != null && FIXES.get(type);
  }

  private static final ClassValue<Boolean> FIXES =
      new ClassValue<>() {
        @Override
        protected Boolean computeValue(Class<?> type) {
          return fixesSome(type, new HashSet<>());
        }
      };

  private static boolean fixesSome(Type type, Set<Class<?>> seen) {
    if (type instanceof java.lang.reflect.ParameterizedType of) {
      return java.util.Arrays.stream(of.getActualTypeArguments())
          .anyMatch(one -> fixesSome(one, seen));
    }
    if (type instanceof Class<?> array && array.isArray()) {
      return fixesSome(array.getComponentType(), seen);
    }
    return type instanceof Class<?> c
        && FieldAccess.isApplicationType(c)
        && seen.add(c)
        && fieldsOf(c).stream()
            .anyMatch(
                field ->
                    isFixedAlways(c, field)
                        || java.util.stream.Stream.of(
                                io.mateu.uidl.annotations.HiddenInEditor.class,
                                io.mateu.uidl.annotations.HiddenInCreate.class,
                                io.mateu.uidl.annotations.GeneratedValue.class,
                                io.mateu.uidl.annotations.EditableOnlyWhenCreating.class)
                            .anyMatch(one -> MetaAnnotations.isPresent(field, one))
                        || fixesSome(field.getGenericType(), seen));
  }

  // ── what is protected ──────────────────────────────────────────────────────────────────────

  private boolean isGuarded(Class<?> type, List<Stored> stored) {
    return FieldAccess.isGuarded(type, httpRequest)
        || stored.stream()
            .anyMatch(
                one ->
                    one.object() != null
                        && FieldAccess.isGuarded(one.object().getClass(), httpRequest));
  }

  /** Whether it matters which row is which: some of what they say is not the caller's to say. */
  private boolean protectsFrom(Class<?> type, List<Stored> stored) {
    return FieldAccess.protectsFrom(type, httpRequest)
        || stored.stream()
            .map(Stored::object)
            .filter(Objects::nonNull)
            .map(Object::getClass)
            .distinct()
            .anyMatch(one -> FieldAccess.protectsFrom(one, httpRequest));
  }

  private static Stored[] inOrder(List<?> posted, List<Stored> stored) {
    var out = new Stored[posted.size()];
    if (posted.size() != stored.size()) {
      return out; // nothing of them is kept from the caller, and nothing says which is which
    }
    for (int i = 0; i < out.length && i < stored.size(); i++) {
      out[i] = stored.get(i);
    }
    return out;
  }

  private boolean mayWrite(Class<?> type, List<Stored> stored, Field field) {
    return FieldAccess.mayWrite(type, field, httpRequest)
        && stored.stream()
            .allMatch(
                one ->
                    one.object() == null || FieldAccess.mayWrite(one.object(), field, httpRequest));
  }

  private boolean mayRead(Class<?> type, Stored stored, Field field) {
    return FieldAccess.mayRead(type, field, httpRequest)
        && (stored.object() == null || FieldAccess.mayRead(stored.object(), field, httpRequest));
  }

  private boolean protects(Type type, Stored stored) {
    return !isNothing(protectedOf(type, stored, 0));
  }

  private static boolean isNothing(Object kept) {
    return kept == null
        || (kept instanceof Map<?, ?> map && map.values().stream().allMatch(HeldObjects::isNothing))
        || (kept instanceof List<?> list && list.stream().allMatch(HeldObjects::isNothing));
  }

  /** What the caller may not write of a stored value, at any depth, and nothing else. */
  private Object protectedOf(Type type, Stored stored, int depth) {
    var raw = rawOf(type);
    if (raw == null || stored.said() == null || depth > MAX_DEPTH) {
      return null;
    }
    if (stored.said() instanceof List<?>) {
      var element = raw.isArray() ? raw.getComponentType() : argumentOf(type, 0);
      return rowsOf(stored).stream().map(one -> protectedOf(element, one, depth + 1)).toList();
    }
    if (!(stored.said() instanceof Map<?, ?> said)) {
      return null;
    }
    var out = new TreeMap<String, Object>();
    if (Map.class.isAssignableFrom(raw)) {
      said.keySet()
          .forEach(
              key ->
                  out.put(
                      String.valueOf(key),
                      protectedOf(argumentOf(type, 1), underKey(stored, key), depth + 1)));
      return out;
    }
    if (Optional.class.equals(raw)) {
      raw = rawOf(argumentOf(type, 0));
    }
    var declared = raw;
    raw = classOf(raw, stored);
    if (!FieldAccess.isApplicationType(raw)) {
      return null;
    }
    if (raw != declared) {
      out.put("", List.of(raw.getName()));
    }
    for (var field : fieldsOf(raw)) {
      var name = field.getName();
      if (!field.getDeclaringClass().isAssignableFrom(declared)
          || !mayWrite(raw, List.of(stored), field)) {
        // said even when it is null: that is a value too
        out.put(name, List.of(Optional.ofNullable(said.get(name))));
        continue;
      }
      var inside =
          protectedOf(
              field.getGenericType(),
              new Stored(said.get(name), FieldAccess.valueIn(field, stored.object())),
              depth + 1);
      if (!isNothing(inside)) {
        out.put(name, inside);
      }
    }
    return out;
  }

  private NotSaved untold() {
    return new NotSaved(
        "The rows of "
            + label
            + " can't be told apart. Reload the page and change them one at a time.");
  }

  private static final Set<String> UNTOLD = java.util.concurrent.ConcurrentHashMap.newKeySet();

  /**
   * Which row each one is, in a page that has only the list it was made with: its own code may have
   * changed it since, so one that cannot be told is no reason to refuse what the page is asked.
   */
  private Stored[] toldOfPage(Class<?> type, List<?> posted, List<Stored> stored) {
    if (isNotToldIts(type)) {
      var came = cameAt(path) instanceof List<?> all && all.size() == posted.size() ? all : posted;
      return new Rows(type, type, posted, stored).asTheyAre(came);
    }
    try {
      return new Rows(type, type, posted, stored).told();
    } catch (NotSaved untold) {
      if (UNTOLD.add(type.getName())) {
        log.warn(
            "A list of {} in a page says no id, and its rows can't be told apart: what the user may"
                + " not change of the ones they changed is what the class says. Give the rows a"
                + " visible id.",
            type.getSimpleName());
      }
      var rows = new Rows(type, type, posted, stored);
      rows.unchanged(Map.of());
      return rows.told;
    }
  }

  // ── which row is which ─────────────────────────────────────────────────────────────────────

  private final class Rows {

    private final Class<?> type;
    private final Class<?> declared;
    private final List<?> posted;
    private final List<Stored> stored;
    private final Stored[] told;

    /** The posted ones not told yet, and the stored ones that are nobody's, by position. */
    private final TreeSet<Integer> pending = new TreeSet<>();

    private final TreeSet<Integer> free = new TreeSet<>();

    /** {@code declared}: by the list, where {@code type} is what its rows are of. */
    Rows(Class<?> type, Class<?> declared, List<?> posted, List<Stored> stored) {
      this.type = type;
      this.declared = declared;
      this.posted = posted;
      this.stored = stored;
      this.told = new Stored[posted.size()];
      for (int i = 0; i < posted.size(); i++) {
        if (posted.get(i) instanceof Map<?, ?>) {
          pending.add(i);
        }
      }
      for (int i = 0; i < stored.size(); i++) {
        free.add(i);
      }
    }

    private void tell(int row, int of) {
      told[row] = stored.get(of);
      pending.remove(row);
      free.remove(of);
    }

    private Map<?, ?> row(int i) {
      return (Map<?, ?>) posted.get(i);
    }

    /** The stored row each posted one is, or null for a new one. */
    Stored[] told() {
      var id = idOf();
      if (id != null) {
        byId(id);
        return told;
      }
      var numbers = numbers();
      var twins = unchanged(numbers);
      var count = count(numbers);
      twins(twins, numbers, count);
      rest(numbers, count);
      return told;
    }

    /**
     * Only those that {@code came} as one of the stored is, each of these once and in order. Of the
     * ones that look the same and hide something different, none: nothing sent says which is which.
     */
    Stored[] asTheyAre(List<?> came) {
      var fields =
          visible().stream().filter(field -> !ClientWritableFields.neverTravels(field)).toList();
      var alike = new LinkedHashMap<List<Object>, List<Integer>>();
      for (int i = 0; i < stored.size(); i++) {
        alike
            .computeIfAbsent(
                says(fields, stored.get(i).said(), stored.get(i)), k -> new ArrayList<>())
            .add(i);
      }
      var rows = new LinkedHashMap<List<Integer>, List<Integer>>();
      for (var i : List.copyOf(pending)) {
        var row = came.get(i) instanceof Map<?, ?> one ? one : row(i);
        var same = alike.get(says(fields, row, Stored.NONE));
        if (same == null) {
          var read = readAs(type, row);
          same = read == null ? null : alike.get(says(fields, read, Stored.NONE));
        }
        if (same != null) {
          rows.computeIfAbsent(same, k -> new ArrayList<>()).add(i);
        }
      }
      rows.forEach(
          (same, ones) -> {
            if (same.size() == 1 || protectTheSame(new LinkedHashSet<>(same))) {
              for (int n = 0; n < Math.min(ones.size(), same.size()); n++) {
                tell(ones.get(n), same.get(n));
              }
            }
          });
      return told;
    }

    private List<Object> says(List<Field> fields, Object said, Stored of) {
      return saying(fields, said instanceof Map<?, ?> map ? withNoBlanks(map) : said, of);
    }

    /**
     * As {@link #told}, when all that is kept is what nobody edits: none is refused. The ones that
     * say the same; then the ones that say the same of what is kept, which came with them; then the
     * ones their number tells, or their place among as many. The others are new.
     */
    Stored[] toldOfFixed() {
      unchanged(Map.of())
          .forEach(
              (row, same) ->
                  same.stream().filter(free::contains).findFirst().ifPresent(at -> tell(row, at)));
      var kept = visible().stream().filter(field -> isFixed(type, field, true)).toList();
      var numbers = new LinkedHashMap<Integer, Integer>();
      for (var i : List.copyOf(pending)) {
        var number = row(i).get("_rowNumber");
        if (number != null && !isNumber(number)) {
          pending.remove(i); // added by the user
          continue;
        }
        var said = kept.stream().filter(field -> row(i).containsKey(field.getName())).toList();
        if (!said.isEmpty()) {
          var says = saying(said, row(i), Stored.NONE);
          var at =
              free.stream()
                  .filter(one -> says.equals(saying(said, stored.get(one).said(), stored.get(one))))
                  .findFirst();
          if (at.isPresent()) {
            tell(i, at.get());
            continue;
          }
        }
        if (number != null) {
          var place = new java.math.BigDecimal(number.toString().trim());
          if (place.signum() >= 0
              && place.compareTo(java.math.BigDecimal.valueOf(stored.size())) < 0
              && place.stripTrailingZeros().scale() <= 0) {
            numbers.put(i, place.intValue());
          }
        }
      }
      // numbered again after one was taken away, a number is another row's: it tells among as many
      if (posted.size() >= stored.size()
          && new HashSet<>(numbers.values()).size() == numbers.size()) {
        numbers.forEach(
            (row, at) -> {
              if (free.contains(at)) {
                tell(row, at);
              }
            });
      }
      if (posted.size() == stored.size()) {
        for (var i : List.copyOf(pending)) {
          if (free.contains(i)) {
            tell(i, i);
          }
        }
      }
      return told;
    }

    private Field idOf() {
      var id = ClientWritableFields.declaredIdOf(type);
      return id == null
          ? null
          : fieldsOf(type).stream()
              .filter(field -> field.getName().equals(id))
              .filter(
                  field ->
                      mayWrite(type, stored, field)
                          && stored.stream().allMatch(one -> mayRead(type, one, field)))
              .findFirst()
              .orElse(null);
    }

    private void byId(Field id) {
      var places = new LinkedHashMap<String, Integer>();
      for (int i = 0; i < stored.size(); i++) {
        if (stored.get(i).said() instanceof Map<?, ?> one && one.get(id.getName()) != null) {
          places.putIfAbsent(one.get(id.getName()).toString(), i);
        }
      }
      for (var i : List.copyOf(pending)) {
        var said = row(i).get(id.getName());
        var at = said == null ? null : places.remove(said.toString());
        if (said != null && at == null) {
          // written another way
          var same = places.keySet().stream().filter(one -> isSameId(type, said, one)).findFirst();
          at = same.map(places::remove).orElse(null);
        }
        if (at != null) {
          tell(i, at);
        }
      }
    }

    /** The number each posted row says it had. One added by the user has none: it is new. */
    private Map<Integer, Integer> numbers() {
      var out = new LinkedHashMap<Integer, Integer>();
      var seen = new HashSet<Integer>();
      for (var i : List.copyOf(pending)) {
        var said = row(i).get("_rowNumber");
        if (said == null) {
          continue;
        }
        java.math.BigDecimal number;
        try {
          number = new java.math.BigDecimal(said.toString().trim());
        } catch (NumberFormatException notANumber) {
          pending.remove(i);
          continue;
        }
        int whole;
        try {
          whole = number.intValueExact();
        } catch (ArithmeticException fractional) {
          throw untold();
        }
        if (whole < 0 || !seen.add(whole)) {
          throw untold();
        }
        out.put(i, whole);
      }
      return out;
    }

    /**
     * Tells the rows that say the same as exactly one stored; answers the ones that say the same as
     * several, with those.
     */
    private Map<Integer, Set<Integer>> unchanged(Map<Integer, Integer> numbers) {
      var twins = new LinkedHashMap<Integer, Set<Integer>>();
      // by what they say, and not each one against each other: a request may bring many
      var names = visible();
      var alike = new java.util.HashMap<String, Map<List<Object>, Set<Integer>>>();
      for (var i : List.copyOf(pending)) {
        var carried = names.stream().filter(field -> row(i).containsKey(field.getName())).toList();
        if (carried.isEmpty()) {
          continue;
        }
        var key = String.join(",", carried.stream().map(Field::getName).toList());
        if (!alike.containsKey(key) && alike.size() >= MAX_KINDS) {
          continue; // rows of one list carry the same fields: these go on as changed
        }
        var same =
            alike
                .computeIfAbsent(
                    key,
                    k -> {
                      var by = new java.util.HashMap<List<Object>, Set<Integer>>();
                      for (int s = 0; s < stored.size(); s++) {
                        by.computeIfAbsent(
                                saying(carried, stored.get(s).said(), stored.get(s)),
                                said -> new LinkedHashSet<>())
                            .add(s);
                      }
                      return by;
                    })
                .getOrDefault(saying(carried, row(i), Stored.NONE), Set.of());
        if (same.size() == 1) {
          var at = same.iterator().next();
          if (free.contains(at)) {
            tell(i, at);
            if (numbers.containsKey(i) && !numbers.get(i).equals(at)) {
              contradicted = true;
            }
          }
        } else if (!same.isEmpty()) {
          twins.put(i, same);
        }
      }
      return twins;
    }

    private boolean contradicted;

    private List<Field> visible() {
      return fieldsOf(type).stream()
          .filter(field -> stored.stream().allMatch(one -> mayRead(type, one, field)))
          .filter(field -> FieldAccess.mayRead(type, field, httpRequest))
          .toList();
    }

    private List<Object> saying(List<Field> fields, Object said, Stored of) {
      return fields.stream()
          .map(
              field ->
                  Optional.ofNullable(
                      seen(
                          field.getGenericType(),
                          said instanceof Map<?, ?> row ? row.get(field.getName()) : null,
                          FieldAccess.valueIn(field, of.object()),
                          0)))
          .map(Object.class::cast)
          .toList();
    }

    private boolean count(Map<Integer, Integer> numbers) {
      return !contradicted
          && numbers.size() == stored.size()
          && numbers.values().stream().allMatch(number -> number < stored.size());
    }

    private void twins(
        Map<Integer, Set<Integer>> twins, Map<Integer, Integer> numbers, boolean count) {
      if (count) {
        return; // the number says which of them each one is
      }
      var groups = new LinkedHashMap<Set<Integer>, List<Integer>>();
      twins.forEach((row, same) -> groups.computeIfAbsent(same, k -> new ArrayList<>()).add(row));
      groups.forEach(
          (same, rows) -> {
            if (rows.size() != same.size() && !protectTheSame(same)) {
              throw untold();
            }
            var places = same.iterator();
            for (var row : rows) {
              if (places.hasNext()) {
                tell(row, places.next());
              }
            }
          });
    }

    private void rest(Map<Integer, Integer> numbers, boolean count) {
      if (pending.isEmpty() || free.isEmpty()) {
        return; // all the others are new
      }
      if (count) {
        for (var i : List.copyOf(pending)) {
          var at = numbers.get(i);
          if (at == null) {
            continue; // new
          }
          if (!free.contains(at)) {
            throw untold();
          }
          tell(i, at);
        }
        return;
      }
      if (pending.size() == 1
          && free.size() == 1
          && pending.first().equals(free.first())
          && posted.size() - added() == stored.size()) {
        tell(pending.first(), free.first());
        return;
      }
      // one that is not at the place of any left may be new, and a new one has the class's values
      if (protectTheSame(free) && (pending.containsAll(free) || protectsAsANewOne(free.first()))) {
        // each takes the one at its place, and the rest of them in order
        for (var i : List.copyOf(pending)) {
          if (free.contains(i)) {
            tell(i, i);
          }
        }
        for (var i : List.copyOf(pending)) {
          if (!free.isEmpty()) {
            tell(i, free.first());
          }
        }
        return;
      }
      throw untold();
    }

    /** The rows the user added: the ones that are named and not numbered. */
    private long added() {
      return posted.stream()
          .filter(
              one ->
                  one instanceof Map<?, ?> row
                      && row.get("_rowNumber") != null
                      && !isNumber(row.get("_rowNumber")))
          .count();
    }

    private boolean protectTheSame(Set<Integer> places) {
      return places.stream()
              .map(at -> Optional.ofNullable(protectedOf(declared, stored.get(at), 0)))
              .distinct()
              .count()
          <= 1;
    }

    private boolean protectsAsANewOne(int at) {
      try {
        var made =
            io.mateu.uidl.interfaces.MateuInstanceFactory.newInstance(type, Map.of(), httpRequest);
        var said = io.mateu.core.infra.declarative.FormViewModel.toMap(made);
        return Objects.equals(
            protectedOf(declared, stored.get(at), 0),
            protectedOf(declared, new Stored(said, made), 0));
      } catch (RuntimeException unknown) {
        return false;
      }
    }
  }

  private static final int MAX_KINDS = 32;

  private static boolean isNumber(Object said) {
    try {
      new java.math.BigDecimal(said.toString().trim());
      return true;
    } catch (NumberFormatException e) {
      return false;
    }
  }

  /** A value as the caller sees it, to be compared: a number or a date may travel as a text. */
  private Object seen(Type type, Object said, Object object, int depth) {
    if (said == null || depth > MAX_DEPTH) {
      return null;
    }
    var raw = rawOf(type);
    if (said instanceof Collection<?> list) {
      var element = raw != null && raw.isArray() ? raw.getComponentType() : argumentOf(type, 0);
      var rows = rowsOf(new Stored(List.copyOf(nullsAsNone(list)), object));
      return rows.stream()
          .map(one -> Optional.ofNullable(seen(element, one.said(), one.object(), depth + 1)))
          .toList();
    }
    if (said instanceof Map<?, ?> map) {
      var of = Optional.class.equals(raw) ? rawOf(argumentOf(type, 0)) : raw;
      var held = object instanceof Optional<?> optional ? optional.orElse(null) : object;
      var out = new TreeMap<String, Object>();
      if (!FieldAccess.isApplicationType(of)) {
        map.forEach(
            (key, value) ->
                out.put(
                    String.valueOf(key),
                    Optional.ofNullable(
                        seen(
                            argumentOf(type, 1),
                            value,
                            underKey(new Stored(map, held), key).object(),
                            depth + 1))));
        return out;
      }
      for (var field : fieldsOf(of)) {
        var value = map.get(field.getName());
        if (value != null
            && FieldAccess.mayRead(of, field, httpRequest)
            && (held == null || FieldAccess.mayRead(held, field, httpRequest))) {
          out.put(
              field.getName(),
              Optional.ofNullable(
                  seen(
                      field.getGenericType(), value, FieldAccess.valueIn(field, held), depth + 1)));
        }
      }
      return out;
    }
    return said instanceof Number number
        ? new java.math.BigDecimal(number.toString()).stripTrailingZeros().toPlainString()
        : said.toString();
  }

  private static List<Object> nullsAsNone(Collection<?> list) {
    return list.stream().map(one -> one == null ? (Object) "" : one).toList();
  }

  // ── shapes ─────────────────────────────────────────────────────────────────────────────────

  @SuppressWarnings("unchecked")
  private static Map<String, Object> asRow(Map<?, ?> row) {
    return (Map<String, Object>) row;
  }

  private static List<Field> fieldsOf(Class<?> type) {
    return getAllFields(type).stream()
        .filter(field -> !Modifier.isStatic(field.getModifiers()))
        .filter(field -> !MetaAnnotations.isPresent(field, io.mateu.uidl.annotations.Menu.class))
        .toList();
  }

  private static List<Stored> rowsOf(Stored stored) {
    if (!(stored.said() instanceof List<?> said)) {
      return List.of();
    }
    var objects =
        stored.object() instanceof Collection<?> collection
            ? new ArrayList<Object>(collection)
            : stored.object() instanceof Object[] array ? java.util.Arrays.asList(array) : null;
    var known = objects != null && objects.size() == said.size();
    var out = new ArrayList<Stored>(said.size());
    for (int i = 0; i < said.size(); i++) {
      out.add(new Stored(said.get(i), known ? objects.get(i) : null));
    }
    return out;
  }

  private static Stored underKey(Stored stored, Object key) {
    if (!(stored.said() instanceof Map<?, ?> said) || !said.containsKey(key)) {
      return Stored.NONE;
    }
    Object object = null;
    if (stored.object() instanceof Map<?, ?> held) {
      for (var entry : held.entrySet()) {
        if (String.valueOf(entry.getKey()).equals(String.valueOf(key))) {
          object = entry.getValue();
        }
      }
    }
    return new Stored(said.get(key), object);
  }

  private static Class<?> rawOf(Type type) {
    if (type instanceof ParameterizedType parameterized) {
      return rawOf(parameterized.getRawType());
    }
    if (type instanceof WildcardType wildcard) {
      return rawOf(wildcard.getUpperBounds()[0]);
    }
    return type instanceof Class<?> c ? c : null;
  }

  private static Type argumentOf(Type type, int index) {
    return type instanceof ParameterizedType parameterized
            && parameterized.getActualTypeArguments().length > index
        ? parameterized.getActualTypeArguments()[index]
        : null;
  }
}
