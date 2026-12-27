package io.mateu.core.infra.declarative;

import static io.mateu.core.domain.BasicTypeChecker.isBasic;
import static io.mateu.core.infra.JsonSerializer.fromJson;
import static io.mateu.core.infra.JsonSerializer.toJson;
import static io.mateu.core.infra.reflection.read.AllFieldsProvider.getAllFields;
import static io.mateu.core.infra.reflection.read.HolderFieldChecker.isNonDataHolder;
import static io.mateu.core.infra.reflection.read.ValueProvider.getValue;

import java.lang.reflect.Modifier;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

final class FormViewSerializer {

  static Map<String, Object> toMap(Object instance) {
    return toMap(instance, List.of());
  }

  private static Map<String, Object> toMap(Object instance, List<Class<?>> holders) {
    var within = RepeatedForms.within(holders, instance);
    var map = fromJson(toJson(instance));
    // Callable/Supplier/Component holder fields are UI, not data — drop the entries Jackson
    // produced for them (a lambda serializes as {}) so they never reach the component state.
    getAllFields(instance.getClass()).stream()
        .filter(field -> isNonDataHolder(field))
        .forEach(field -> map.remove(field.getName()));
    // ...and so are the dependencies the view HOLDS — an injected field, or a final one typed by
    // an interface or abstract class (a service, a store port): Jackson serialised them through the
    // view's getters, sending the bean's readable properties to the browser (GA round 2, J3); so
    // is a final field of a concrete bean type, or any final object field of a routed view (see
    // isHeldDependency). Another final field of a concrete type stays: an immutable entity's
    // constructor reads it back from this map (a crud save's baseline).
    getAllFields(instance.getClass()).stream()
        .filter(field -> isHeldDependency(instance.getClass(), field))
        .forEach(field -> map.remove(field.getName()));
    getAllFields(instance.getClass()).stream()
        .filter(
            field ->
                !isBasic(field.getType())
                    && !field.getType().isEnum()
                    && !field.getType().isArray()
                    && !Collection.class.isAssignableFrom(field.getType())
                    && !Map.class.isAssignableFrom(field.getType())
                    // an Instant or a date with its offset is one value, already written: read as
                    // a nested object, it broke the page
                    && !java.time.temporal.Temporal.class.isAssignableFrom(field.getType())
                    && !isNonDataHolder(field)
                    // transient = framework wiring (e.g. the current request), never state: Jackson
                    // already skips it, and so must this nested-object pass
                    && !Modifier.isTransient(field.getModifiers())
                    && !isHeldDependency(instance.getClass(), field)
                    && (instance.getClass().isRecord() || !Modifier.isFinal(field.getModifiers())))
        .forEach(
            field -> {
              var value = getValue(field, instance);
              if (value != null) {
                if (value instanceof Class || isBasic(value)) {
                  map.put(field.getName(), value);
                } else if (!RepeatedForms.isFreeForm(value)) { // which is already there, whole
                  var cleanedNested =
                      toMap(value, within).entrySet().stream()
                          .filter(entry -> entry.getValue() != null)
                          .collect(Collectors.toMap(Map.Entry::getKey, Map.Entry::getValue));
                  // Replace the Jackson-serialized husk kept under the field name (it still
                  // carries {} entries for the nested instance's own holder fields) with the
                  // CLEANED nested map — rehydration pours this map back into the nested instance
                  // via Jackson, and an unconstructible Callable/Supplier/Component husk would
                  // fail the whole nested object's rehydration.
                  map.put(field.getName(), cleanedNested);
                  if (value instanceof io.mateu.uidl.data.Amount) {
                    // one field, edited as a whole by its widget: no flattened copies — a stale
                    // `total-value` beside the edited `total` would win when the state is read back
                    return;
                  }
                  if (!RepeatedForms.isRepeated(value, within)) {
                    return;
                  }
                  map.putAll(
                      cleanedNested.entrySet().stream()
                          .collect(
                              Collectors.toMap(
                                  entry -> field.getName() + "-" + entry.getKey(),
                                  Map.Entry::getValue)));
                }
              }
            });
    return map;
  }

  /** Whether {@code type} holds a dependency (see {@link #isHeldDependency}). */
  static boolean holdsDependencies(Class<?> type) {
    return HOLDS_DEPENDENCIES.get(type);
  }

  private static final ClassValue<Boolean> HOLDS_DEPENDENCIES =
      new ClassValue<>() {
        @Override
        protected Boolean computeValue(Class<?> type) {
          return getAllFields(type).stream().anyMatch(field -> isHeldDependency(type, field));
        }
      };

  /**
   * A dependency the view HOLDS rather than state it carries — an injected field, or a final one
   * typed by an interface or abstract class (a service, a store port): Jackson serialised them
   * through the view's getters, sending the bean's readable properties to the browser (GA round 2,
   * J3) — and a final field of a concrete bean type, or any final object field of a routed view
   * ({@link #holdsAConcreteBean}). Any other final field of a concrete type stays: an immutable
   * entity's constructor reads it back from this map (a crud save's baseline), and the client can
   * no longer write it either way.
   */
  static boolean isHeldDependency(Class<?> owner, java.lang.reflect.Field field) {
    if (owner.isRecord() || Modifier.isStatic(field.getModifiers())) {
      return false;
    }
    return io.mateu.core.application.security.WireTypes.isInjected(field)
        || (Modifier.isFinal(field.getModifiers())
            && (holdsAnObject(field) || holdsAConcreteBean(owner, field)));
  }

  /**
   * A final field of a CONCRETE class that is a dependency, not a value: the constructor-injection
   * idiom ({@code private final OrderService service} + Lombok {@code @Getter}) sent the service's
   * readable properties to the browser (GA round 2, J3 read side, still open on rc.1). It is one
   * when the field's type carries a bean stereotype or scope (Spring
   * {@code @Service}/{@code @Component}/{@code @Repository}…, CDI/Micronaut scopes, {@code @Named},
   * {@code @Singleton}, {@code @ConfigurationProperties}, directly or as a meta-annotation), or
   * when the field lives in a ROUTED view ({@code @UI}): Mateu builds a view per request from its
   * constructor and initialisers, never from this map, so a final field of a view never needs to
   * travel — whereas an immutable entity's final value objects do (a crud save rebuilds it from its
   * map).
   */
  private static boolean holdsAConcreteBean(Class<?> owner, java.lang.reflect.Field field) {
    var type = field.getType();
    if (type.isInterface()
        || type.isPrimitive()
        || type.isRecord()
        || isBasic(type)
        || type.isEnum()
        || type.isArray()
        || Collection.class.isAssignableFrom(type)
        || Map.class.isAssignableFrom(type)
        || isNonDataHolder(field)) {
      return false;
    }
    return owner.isAnnotationPresent(io.mateu.uidl.annotations.UI.class) || BEAN_TYPES.get(type);
  }

  /** Simple names of the annotations that make a class a container-managed bean. */
  private static final java.util.Set<String> BEAN_ANNOTATIONS =
      java.util.Set.of(
          "Component",
          "Service",
          "Repository",
          "Controller",
          "RestController",
          "Configuration",
          "ConfigurationProperties",
          "Named",
          "Singleton",
          "ApplicationScoped",
          "RequestScoped",
          "SessionScoped",
          "Dependent",
          "Prototype",
          "Context",
          "Bean",
          "Factory",
          "Stateless",
          "Stateful");

  private static final ClassValue<Boolean> BEAN_TYPES =
      new ClassValue<>() {
        @Override
        protected Boolean computeValue(Class<?> type) {
          for (var c = type; c != null && c != Object.class; c = c.getSuperclass()) {
            if (annotatedAsBean(c, new java.util.HashSet<>())) {
              return true;
            }
          }
          return false;
        }
      };

  private static boolean annotatedAsBean(
      java.lang.reflect.AnnotatedElement element, java.util.Set<Class<?>> seen) {
    for (var annotation : element.getAnnotations()) {
      var annotationType = annotation.annotationType();
      if (BEAN_ANNOTATIONS.contains(annotationType.getSimpleName())) {
        return true;
      }
      var name = annotationType.getName();
      if (!name.startsWith("java.")
          && seen.add(annotationType)
          && annotatedAsBean(annotationType, seen)) {
        return true;
      }
    }
    return false;
  }

  /** A field typed by an interface or abstract class that is not a value, a collection or a map. */
  private static boolean holdsAnObject(java.lang.reflect.Field field) {
    var type = field.getType();
    return (type.isInterface() || Modifier.isAbstract(type.getModifiers()))
        && !type.isPrimitive()
        && !isBasic(type)
        && !type.isEnum()
        && !type.isArray()
        && !Collection.class.isAssignableFrom(type)
        && !Map.class.isAssignableFrom(type)
        && !isNonDataHolder(field);
  }

  private FormViewSerializer() {}
}
