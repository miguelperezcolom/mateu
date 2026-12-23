package io.mateu.core.infra.reflection.write;

import static io.mateu.core.infra.reflection.read.ActualValueExtractor.getActualValue;
import static io.mateu.core.infra.reflection.read.FieldByNameProvider.getFieldByName;
import static io.mateu.core.infra.reflection.read.HolderFieldChecker.isNonDataHolder;
import static io.mateu.core.infra.reflection.write.ValueWriter.setValue;

import io.mateu.core.domain.ports.InstanceFactory;
import io.mateu.uidl.interfaces.HttpRequest;
import java.lang.reflect.Field;
import java.util.Map;
import lombok.extern.slf4j.Slf4j;

@Slf4j
public class Hydrater {

  public static <T> T hydrate(
      T object,
      Map<String, Object> data,
      InstanceFactory instanceFactory,
      HttpRequest httpRequest) {
    // Every view gets the request state, a Hydratable one included: its hook runs AFTER this
    // (ReflectionInstanceFactory.hydrateIfNeeded) to derive or load more from the populated fields,
    // as its javadoc says. Skipping the state for it lost everything the user had typed on each
    // action, and the hook only ever saw the field initializers.
    if (data != null) {
      // what the server put in it may be of a class of its own, whose rules count as well
      var writable =
          io.mateu.core.domain.FieldAccess.inServerScope()
              ? data
              : io.mateu.core.domain.FieldAccess.writableInto(object, data, httpRequest);
      writable
          .entrySet()
          .forEach(
              entry -> {
                try {
                  // A dotted key (pay.salary) is not a spelling the client ever sends — nested
                  // forms travel as nested maps or flattened a-b keys — but the writer follows it
                  // through the parent's getter, so it reached fields past every access rule of
                  // the parent and past beans the view only holds (GA round 2, J2/J3). Never.
                  if (entry.getKey() == null || entry.getKey().indexOf('.') >= 0) {
                    log.debug(
                        "Dropped dotted state key '{}' for {}",
                        entry.getKey(),
                        object.getClass().getSimpleName());
                    return;
                  }
                  // Callable/Supplier/Component holder fields never round-trip as data —
                  // writing their state entry back (always null) would destroy the initializer.
                  var field = getFieldByName(object.getClass(), entry.getKey());
                  if (field != null && isNonDataHolder(field)) {
                    return;
                  }
                  if (field != null && !isClientWritable(field, httpRequest)) {
                    log.debug(
                        "Dropped client state for permission-protected field '{}' of {}",
                        entry.getKey(),
                        object.getClass().getSimpleName());
                    return;
                  }
                  // a final or injected field holds what the server gave the view (a service, a
                  // store, a configuration bean, possibly shared by every request): never a value
                  // to take from the client, nor an object to pour the client's map into (J3).
                  // The one exception is a DECLARED nested form — a final @Inline field of an
                  // application type, the form owning its sub-form instance — updated in place
                  // with the keys the client sent, under the same field rules.
                  if (field != null && isHeldReference(field)) {
                    if (isDeclaredNestedForm(field) && entry.getValue() instanceof Map<?, ?> map) {
                      var held =
                          io.mateu.core.infra.reflection.read.ValueProvider.getValue(field, object);
                      if (held != null) {
                        @SuppressWarnings("unchecked")
                        var incoming = (Map<String, Object>) map;
                        // bound into the form's OWN copy, never into the held object: a field
                        // initialised to a shared instance (a static default) would otherwise
                        // carry one caller's values to every later request (parity D8/Y6)
                        var copy = copyOf(held);
                        hydrate(
                            copy,
                            io.mateu.core.domain.FieldAccess.inServerScope()
                                ? incoming
                                : io.mateu.core.domain.FieldAccess.writableInto(
                                    held, incoming, httpRequest),
                            instanceFactory,
                            httpRequest);
                        replaceHeld(field, object, copy);
                      }
                      return;
                    }
                    log.debug(
                        "Dropped client state for held (final/injected) field '{}' of {}",
                        entry.getKey(),
                        object.getClass().getSimpleName());
                    return;
                  }
                  var kept =
                      field == null || io.mateu.core.domain.FieldAccess.inServerScope()
                          ? entry.getValue()
                          : io.mateu.core.infra.declarative.orchestrators.crud.HeldObjects.ofPage(
                              field, entry.getValue(), object, httpRequest);
                  if (kept != entry.getValue()) {
                    if (kept == null) {
                      setValue(entry.getKey(), object, null);
                      return;
                    }
                    // what the user may not write of it is the server's: written as such
                    var whole = Map.entry(entry.getKey(), kept);
                    setValue(
                        entry.getKey(),
                        object,
                        io.mateu.core.domain.FieldAccess.asServer(
                            () -> valueOf(whole, object, instanceFactory, httpRequest)));
                    return;
                  }
                  Object actualValue = getActualValue(entry, object, instanceFactory, httpRequest);
                  setValue(entry.getKey(), object, actualValue);
                } catch (io.mateu.core.infra.declarative.orchestrators.crud.NotSaved refused) {
                  throw refused; // nothing says which object it is: the action does not run
                } catch (Exception ex) {
                  warnOnce(object.getClass(), entry.getKey(), ex);
                }
              });
    }
    return object;
  }

  private static Object valueOf(
      Map.Entry<String, Object> entry,
      Object object,
      InstanceFactory instanceFactory,
      HttpRequest httpRequest) {
    try {
      return getActualValue(entry, object, instanceFactory, httpRequest);
    } catch (RuntimeException e) {
      throw e;
    } catch (Exception e) {
      throw new IllegalStateException(e);
    }
  }

  /** The (class, field) pairs already reported, per class so an unloaded class takes them along. */
  private static final ClassValue<java.util.Set<String>> REPORTED =
      new ClassValue<>() {
        @Override
        protected java.util.Set<String> computeValue(Class<?> type) {
          return java.util.concurrent.ConcurrentHashMap.newKeySet();
        }
      };

  /**
   * A value that could not be written into a field: the field silently kept its server-side value
   * (initializer) — a typed value reset, a form that "forgets" what the user entered. That deserves
   * a WARN, but once per (class, field), not once per request. A key that names no field at all is
   * client noise (or probing) and stays at DEBUG, so the set stays bounded by the real fields.
   */
  static void warnOnce(Class<?> type, String key, Exception ex) {
    var field = getFieldByName(type, key);
    if (field != null && REPORTED.get(type).add(key)) {
      // the exception's message is left to DEBUG: it often quotes the rejected VALUE
      log.warn(
          "Could not hydrate field '{}' of {}: {} (the field kept its server-side value; further"
              + " failures of this field are logged at DEBUG)",
          key,
          type.getName(),
          ex.getClass().getSimpleName());
      return;
    }
    log.debug(
        "Could not hydrate field '{}' of {}: {} - {}",
        key,
        type.getSimpleName(),
        ex.getClass().getSimpleName(),
        ex.getMessage());
  }

  /**
   * Write-side enforcement of the field-level access-control annotations: the browser is untrusted,
   * so a field the UI hides ({@code EyesOnly}) or locks ({@code ReadOnlyUnless}, {@code
   * DisabledUnless}) for this request must not be writable by tampering with the component state
   * either. The read side (what is rendered) is enforced by FormFieldFilter / PageFormBuilder; this
   * is its symmetric counterpart. Unauthorized entries are dropped, so the field keeps the
   * server-side value (initializer or whatever load()/actions set) — protected values must be
   * computed server-side, never trusted from the round-tripped state. Class-level restrictions are
   * intentionally not enforced here: a fully read-only view still legitimately round-trips state
   * its actions need (e.g. the id). The rule itself is {@link
   * io.mateu.core.domain.FieldAccess#mayWrite}, shared with every other write path.
   */
  private static boolean isClientWritable(Field field, HttpRequest httpRequest) {
    return io.mateu.core.domain.FieldAccess.inServerScope()
        || io.mateu.core.domain.FieldAccess.mayWrite(field, httpRequest);
  }

  /** A field the view HOLDS rather than one carrying its state: final, or container-injected. */
  static boolean isHeldReference(Field field) {
    return java.lang.reflect.Modifier.isFinal(field.getModifiers())
        || io.mateu.core.domain.InjectionAnnotations.isInjected(field);
  }

  /** A final, non-injected {@code @Inline} field of an application type: a declared sub-form. */
  static boolean isDeclaredNestedForm(Field field) {
    return java.lang.reflect.Modifier.isFinal(field.getModifiers())
        && !io.mateu.core.application.security.WireTypes.isInjected(field)
        && io.mateu.core.infra.reflection.MetaAnnotations.isPresent(
            field, io.mateu.uidl.annotations.Inline.class)
        && io.mateu.core.domain.FieldAccess.isApplicationType(field.getType());
  }

  /**
   * A shallow copy of a declared sub-form's object (same class, every instance field), so the
   * client's values are written into it and never into the object the field held. Throws when the
   * class has no no-arg constructor: the entry is then dropped (warned once) rather than written
   * into an object possibly shared by every request.
   */
  static Object copyOf(Object held) throws ReflectiveOperationException {
    var type = held.getClass();
    var constructor = type.getDeclaredConstructor();
    constructor.setAccessible(true);
    var copy = constructor.newInstance();
    for (var c = type; c != null && c != Object.class; c = c.getSuperclass()) {
      for (var f : c.getDeclaredFields()) {
        if (java.lang.reflect.Modifier.isStatic(f.getModifiers())) {
          continue;
        }
        f.setAccessible(true);
        f.set(copy, f.get(held));
      }
    }
    return copy;
  }

  /** Puts the bound copy in the (final) field of the form, for this request's instance only. */
  static void replaceHeld(Field field, Object owner, Object copy) throws IllegalAccessException {
    field.setAccessible(true);
    field.set(owner, copy);
  }

  public static void setValue(String fn, Object o, Object v) throws Exception {
    ValueWriter.setValue(fn, o, v);
  }
}
