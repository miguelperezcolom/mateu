package io.mateu.core.infra.declarative.orchestrators.crud;

import static io.mateu.core.infra.reflection.read.AllFieldsProvider.getAllFields;

import io.mateu.core.domain.FieldAccess;
import io.mateu.core.domain.MadeClasses;
import io.mateu.core.domain.out.componentmapper.FieldMetadataExtractor;
import io.mateu.core.infra.reflection.MetaAnnotations;
import io.mateu.uidl.interfaces.HttpRequest;
import java.lang.reflect.Field;
import java.lang.reflect.Modifier;
import java.lang.reflect.ParameterizedType;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Optional;

/**
 * An object a record has is drawn as part of its form: its inputs go by the flattened name ({@code
 * address-city}), and the browser sends them next to the object as it was sent. They are what the
 * user edited, so they go over it, at any depth, before anybody asks what the user may write. One
 * that says what was there already changes nothing: a client may have edited the object itself.
 */
final class FlattenedNames {

  private static final int MAX_DEPTH = 8;

  /**
   * The id written in the input of an object that is chosen from a list: all there is to know of it
   * is in the list. One that a client sends with nothing but its id is a reference, and no such.
   */
  static final class WrittenId extends LinkedHashMap<String, Object> {
    private WrittenId(String name, Object id) {
      put(name, id);
    }
  }

  /** An object that is no record of its own, whose id was edited as any other field of it. */
  static final class EditedValue extends LinkedHashMap<String, Object> {
    private EditedValue(Map<String, Object> said) {
      super(said);
    }
  }

  /** One whose user is not told its id, with what was sent of it apart from what was typed. */
  static final class Unnamed extends LinkedHashMap<String, Object> {
    final transient Map<?, ?> asSent;

    private Unnamed(Map<String, Object> said, Map<?, ?> asSent) {
      super(said);
      this.asSent = asSent;
    }
  }

  private FlattenedNames() {}

  /**
   * {@code state} of a {@code type} with its flattened names inside the objects they are of. The
   * same map when there is none. {@code held}: the record, whose objects may be of a class that
   * extends the declared one; {@code was}: what it says.
   */
  static Map<String, Object> within(
      Class<?> type,
      Map<String, Object> state,
      Object held,
      Map<?, ?> was,
      HttpRequest httpRequest) {
    return within(type, state, held, was, httpRequest, 0);
  }

  /**
   * What the inputs of the objects in {@code values}, of a {@code type}, are drawn with, each by
   * its flattened name: the other way round of {@link #within}. One with no value is said to have
   * none, as the form may be showing another object's.
   */
  static Map<String, Object> inputs(
      Class<?> type, Map<String, Object> values, HttpRequest httpRequest) {
    var out = new LinkedHashMap<String, Object>();
    addInputs(type, values, "", out, java.util.Set.of(type), httpRequest, 0);
    return out;
  }

  private static void addInputs(
      Class<?> type,
      Map<?, ?> values,
      String prefix,
      Map<String, Object> out,
      java.util.Set<Class<?>> within,
      HttpRequest httpRequest,
      int depth) {
    if (depth > MAX_DEPTH) {
      return;
    }
    for (var field : getAllFields(type)) {
      var inner = objectOf(field, null);
      var value = inner == null || values == null ? null : values.get(field.getName());
      if (inner == null || (value != null && !(value instanceof Map<?, ?>))) {
        continue;
      }
      var object = (Map<?, ?>) value;
      if (object == null && within.contains(inner)) {
        continue; // a class that has itself inside has no end where there is no object
      }
      var name = prefix + field.getName() + "-";
      for (var each : getAllFields(inner)) {
        if (Modifier.isStatic(each.getModifiers())) {
          continue;
        }
        if (object != null && object.containsKey(each.getName())) {
          out.put(name + each.getName(), object.get(each.getName()));
        } else if (HeldObjects.isTold(inner, each.getName(), httpRequest)) {
          out.put(name + each.getName(), null);
        }
      }
      var inside = new java.util.HashSet<>(within);
      inside.add(inner);
      addInputs(inner, object, name, out, inside, httpRequest, depth + 1);
    }
  }

  /**
   * What was {@code edited} of an object of a {@code type} that said {@code was}, each value in the
   * object whose input it was. An input that says what it was drawn with says nothing.
   */
  static Map<String, Object> edited(
      Class<?> type, Map<String, Object> edited, Map<String, Object> was, HttpRequest httpRequest) {
    var typed = new LinkedHashMap<>(edited);
    var inputs = inputs(type, was, httpRequest);
    inputs.forEach(
        (name, value) -> {
          if (typed.containsKey(name) && isSame(typed.get(name), value)) {
            typed.remove(name);
          }
        });
    for (var name : inputs.keySet()) {
      // an empty check or list is what the form of an object that is not there may send untouched
      for (var dash = name.indexOf('-'); dash > 0; dash = name.indexOf('-', dash + 1)) {
        var object = name.substring(0, dash);
        if (in(was, object) == null) {
          var its = typed.keySet().stream().filter(key -> key.startsWith(object + "-")).toList();
          if (its.stream().allMatch(key -> saysNoObject(typed.get(key)))) {
            its.forEach(typed::remove);
          }
        }
      }
    }
    return within(type, typed, null, was, httpRequest);
  }

  private static boolean saysNoObject(Object value) {
    return isBlank(value)
        || Boolean.FALSE.equals(value)
        || (value instanceof Map<?, ?> map
            && map.values().stream().allMatch(FlattenedNames::saysNoObject));
  }

  private static Map<String, Object> within(
      Class<?> type,
      Map<String, Object> state,
      Object held,
      Map<?, ?> was,
      HttpRequest httpRequest,
      int depth) {
    if (type == null || state == null || depth > MAX_DEPTH) {
      return state;
    }
    Map<String, Object> out = null;
    for (var field : getAllFields(type)) {
      var inner = objectOf(field, held);
      if (inner == null) {
        continue;
      }
      var name = field.getName();
      var value = state.get(name);
      if (value != null && !(value instanceof Map<?, ?>)) {
        continue;
      }
      var prefix = name + "-";
      var names = new ArrayList<String>();
      for (var key : state.keySet()) {
        if (key != null && key.startsWith(prefix) && key.length() > prefix.length()) {
          names.add(key);
        }
      }
      var old = new ArrayList<String>();
      var object = new LinkedHashMap<String, Object>();
      if (value instanceof Map<?, ?> said) {
        said.forEach((key, one) -> object.put(String.valueOf(key), one));
      }
      // the whole of an inner object first, then what is inside it
      names.sort(Comparator.comparingInt(FlattenedNames::steps));
      var before = was != null && was.get(name) instanceof Map<?, ?> map ? map : null;
      if (before != null && !names.isEmpty() && !state.containsKey(name)) {
        // not sent itself: what no name says of it is as it was
        before.forEach((key, one) -> object.put(String.valueOf(key), one));
      }
      var id = HeldObjects.idOf(inner);
      var record = id != null && HeldObjects.isARecord(field, inner);
      var sentId = value instanceof Map<?, ?> said && !isNone(said.get(id)) ? said.get(id) : null;
      var hadId = before == null || isNone(before.get(id)) ? null : before.get(id);
      if (id != null && names.contains(prefix + id) && isNone(state.get(prefix + id))) {
        // an input with no id says nothing of which one it is
        names.remove(prefix + id);
        if (record
            && hadId != null
            && (!state.containsKey(name) || HeldObjects.isSameId(inner, sentId, hadId))
            && names.stream()
                .anyMatch(
                    key -> !isSame(state.get(key), in(before, key.substring(prefix.length()))))) {
          // whoever empties the form of one that others may have does not mean to empty that one
          throw new NotSaved(
              FieldMetadataExtractor.getLabel(field, held, httpRequest)
                  + " can't be changed without its id. Nothing was saved.");
        }
        old.add(prefix + id);
      }
      if (record && sentId != null && !HeldObjects.isSameId(inner, sentId, hadId)) {
        // another one, chosen: it is as it was sent, whatever was typed in the inputs before
        for (var key : java.util.List.copyOf(names)) {
          if (!key.equals(prefix + id)) {
            names.remove(key);
            old.add(key);
          }
        }
      }
      var gone = value == null && before != null && state.containsKey(name);
      if (before != null
          && (isAnother(inner, value, before)
              || (record && gone)
              || (record
                  && value != null
                  && sentId == null
                  && hadId != null
                  && HeldObjects.isTold(inner, id, httpRequest)))) {
        // what the inputs say as it was is of the one before, and no part of this one
        names.removeIf(
            key -> {
              var stale =
                  isSame(state.get(key), in(before, key.substring(prefix.length())))
                      || (key.equals(prefix + id)
                          && HeldObjects.isSameId(inner, state.get(key), hadId));
              if (stale) {
                old.add(key);
              }
              return stale;
            });
      }
      for (var key : names) {
        over(object, key.substring(prefix.length()), state.get(key), before);
      }
      if (value == null
          && names.stream()
              .allMatch(
                  key ->
                      isBlank(state.get(key))
                          || (gone
                              && isSame(
                                  state.get(key), in(before, key.substring(prefix.length())))))) {
        // no object, or no longer, and nothing was written for one
        if (!names.isEmpty() || !old.isEmpty()) {
          out = out == null ? new LinkedHashMap<>(state) : out;
          out.keySet().removeAll(names);
          out.keySet().removeAll(old);
        }
        continue;
      }
      if (gone && (!record || names.stream().noneMatch((prefix + id)::equals))) {
        // taken away: what was typed of it went with it
        out = out == null ? new LinkedHashMap<>(state) : out;
        out.keySet().removeAll(names);
        out.keySet().removeAll(old);
        continue;
      }
      if (value == null
          && record
          && before == null
          && isNone(object.get(id))
          && HeldObjects.isRelation(field)
          && !HeldObjects.creates(field)
          && object.values().stream().anyMatch(one -> !isNone(one))) {
        // something was typed of it, and it is none there is, nor does the store make it
        throw new NotSaved(
            FieldMetadataExtractor.getLabel(field, held, httpRequest)
                + " could not be found. Nothing was saved.");
      }
      var written =
          names.isEmpty()
              ? null
              : writtenId(field, inner, object, value, before, held, httpRequest, depth);
      var whole =
          written != null
              ? written
              : within(inner, object, valueOf(field, held), before, httpRequest, depth + 1);
      var unnamed =
          record
              && value instanceof Map<?, ?>
              && hadId != null
              && !HeldObjects.isSameId(inner, sentId, hadId)
              && written == null
              && HeldObjects.isAReference(field)
              && !HeldObjects.isTold(inner, id, httpRequest);
      if (names.isEmpty() && old.isEmpty() && whole == object && !unnamed) {
        continue;
      }
      out = out == null ? new LinkedHashMap<>(state) : out;
      out.keySet().removeAll(names);
      out.keySet().removeAll(old);
      var edited =
          written == null
              && !names.isEmpty()
              && before != null
              && !HeldObjects.isARecord(field, inner)
              && !isAnother(inner, value, before);
      out.put(
          name,
          edited
              ? new EditedValue(whole)
              : unnamed ? new Unnamed(whole, (Map<?, ?>) value) : whole);
    }
    return out == null ? state : out;
  }

  /**
   * Another id, written in the object's own input: what the other inputs say is of the object there
   * was, and is never saved as the other's. That one is read from the list it is chosen from, when
   * there is one; else it is not saved. Null when the id is the one there was, or of a new one.
   */
  private static WrittenId writtenId(
      Field field,
      Class<?> type,
      Map<String, Object> object,
      Object sent,
      Map<?, ?> before,
      Object held,
      HttpRequest httpRequest,
      int depth) {
    var declared = ClientWritableFields.declaredIdOf(type);
    var id = declared != null || !HeldObjects.writesOver(field) ? declared : HeldObjects.idOf(type);
    var said = id == null ? null : object.get(id);
    if (isNone(said)) {
      return null;
    }
    var had =
        sent instanceof Map<?, ?> map && !isNone(map.get(id))
            ? map.get(id)
            : before == null ? null : before.get(id);
    if (isSame(said, had) || HeldObjects.isSameId(type, said, had)) {
      return null; // the whole object says which it is
    }
    var listed =
        depth == 0 && MetaAnnotations.isPresent(field, io.mateu.uidl.annotations.Lookup.class);
    if (listed) {
      return new WrittenId(id, said);
    }
    if (isNone(had)) {
      if (HeldObjects.writesOver(field)) {
        // nothing says it is not one of those there are, and it would be written over
        throw new NotSaved(
            FieldMetadataExtractor.getLabel(field, held, httpRequest)
                + " can't be given by its id here: what there is with that id would be written"
                + " over.");
      }
      // a new one, unless the store makes none: then it says which of those there are
      if (!HeldObjects.isRelation(field) || HeldObjects.creates(field)) {
        return null;
      }
    } else if (!HeldObjects.isARecord(field, type)) {
      if (!FieldAccess.protectsFrom(type, httpRequest)) {
        return null; // one more field of the record that has it
      }
      throw new NotSaved(
          FieldMetadataExtractor.getLabel(field, held, httpRequest)
              + " can't be changed here, because it has data that you can't see.");
    }
    throw new NotSaved(
        FieldMetadataExtractor.getLabel(field, held, httpRequest)
            + " can't be changed by its id alone: what the form shows of it is of another one.");
  }

  /** Whether the object {@code sent} says it is not the one there was {@code before}. */
  private static boolean isAnother(Class<?> type, Object sent, Map<?, ?> before) {
    var id = HeldObjects.idOf(type);
    return id != null
        && sent instanceof Map<?, ?> map
        && !isNone(map.get(id))
        && !HeldObjects.isSameId(type, map.get(id), before.get(id));
  }

  /** Whether a value says nothing: it is blank, or what a number or a check has from the start. */
  private static boolean isNone(Object value) {
    return isBlank(value)
        || Boolean.FALSE.equals(value)
        || (value instanceof Number number && number.doubleValue() == 0)
        || "0".equals(value);
  }

  private static void over(
      Map<String, Object> object, String name, Object value, Map<?, ?> before) {
    if (value instanceof Map<?, ?> inside && object.get(name) instanceof Map<?, ?>) {
      // the whole of an inner object: name by name, as what is inside it
      inside.forEach((key, one) -> over(object, name + "-" + key, one, before));
      return;
    }
    if (object.containsKey(name) && before != null && isSame(value, before.get(name))) {
      return;
    }
    if (before == null && isBlank(value) && !isBlank(object.get(name))) {
      return; // an input left blank, where there was nothing to take away
    }
    object.put(name, value);
  }

  /** What {@code map} says of a flattened name. */
  private static Object in(Map<?, ?> map, String name) {
    Object at = map;
    for (var step : name.split("-")) {
      at = at instanceof Map<?, ?> inside ? inside.get(step) : null;
    }
    return at;
  }

  private static boolean isSame(Object value, Object before) {
    return (isBlank(value) && isBlank(before))
        || String.valueOf(value).equals(String.valueOf(before))
        || (value instanceof Number one
            && before instanceof Number other
            && one.doubleValue() == other.doubleValue());
  }

  private static int steps(String key) {
    return (int) key.chars().filter(c -> c == '-').count();
  }

  private static boolean isBlank(Object value) {
    return value == null
        || (value instanceof String text && text.isEmpty())
        || (value instanceof Collection<?> all && all.isEmpty())
        || (value instanceof Map<?, ?> map
            && map.values().stream().allMatch(FlattenedNames::isBlank));
  }

  /** The class of the one object {@code field} has, or null when it has none, or several. */
  private static Class<?> objectOf(Field field, Object held) {
    if (Modifier.isStatic(field.getModifiers())) {
      return null;
    }
    var value = valueOf(field, held);
    if (value != null && FieldAccess.isApplicationType(MadeClasses.real(value.getClass()))) {
      return MadeClasses.real(value.getClass());
    }
    var type =
        Optional.class.equals(field.getType())
                && field.getGenericType() instanceof ParameterizedType of
                && of.getActualTypeArguments()[0] instanceof Class<?> element
            ? element
            : field.getType();
    return FieldAccess.isApplicationType(type) ? type : null;
  }

  private static Object valueOf(Field field, Object held) {
    if (held == null || !field.getDeclaringClass().isInstance(held)) {
      return null;
    }
    var value = FieldAccess.valueIn(field, held);
    return value instanceof Optional<?> optional ? optional.orElse(null) : value;
  }
}
