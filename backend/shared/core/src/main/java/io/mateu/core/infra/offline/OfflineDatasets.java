package io.mateu.core.infra.offline;

import static io.mateu.core.infra.reflection.read.AllFieldsProvider.getAllFields;

import io.mateu.core.domain.Authorizer;
import io.mateu.core.infra.reflection.MetaAnnotations;
import io.mateu.uidl.annotations.EyesOnly;
import io.mateu.uidl.annotations.PrimaryKey;
import io.mateu.uidl.di.MateuBeanProvider;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.offline.OfflineDataset;
import io.mateu.uidl.offline.OfflineDatasetDefinition;
import io.mateu.uidl.offline.OfflineDatasetSupplier;
import io.mateu.uidl.offline.SyncDirection;
import io.mateu.uidl.offline.SyncSource;
import java.lang.reflect.Field;
import java.lang.reflect.Modifier;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import lombok.extern.slf4j.Slf4j;

/**
 * The offline datasets of the application: every {@link SyncSource} bean annotated {@link
 * OfflineDataset}, and the definitions of the {@link OfflineDatasetSupplier} beans (a name declared
 * both ways is the supplier's). Read from the container's singleton beans, so a request costs no
 * lookup after the first.
 */
@Slf4j
public final class OfflineDatasets {

  private static final Set<String> WARNED = ConcurrentHashMap.newKeySet();

  private OfflineDatasets() {}

  /** One dataset, with what Mateu derives from its record type. */
  public record Dataset(
      OfflineDatasetDefinition definition,
      SyncSource<Object> source,
      Class<?> type,
      String keyField,
      String versionField,
      boolean canCreateOffline,
      String schema,
      String origin,
      Class<?> boundCrud) {

    public String name() {
      return definition.name();
    }

    public SyncDirection direction() {
      return definition.direction();
    }

    /** The REST sources serving it (a YAML page's data), or null for any other source. */
    public io.mateu.uidl.offline.RestBinding rest() {
      return (Object) source instanceof RestSourceSyncSource r ? r.binding() : null;
    }

    /** Whether devices pull it (DOWN / BOTH). */
    public boolean pulls() {
      return direction() != SyncDirection.UP;
    }

    /** Whether devices push to it (UP / BOTH). */
    public boolean pushes() {
      return direction() != SyncDirection.DOWN;
    }

    /** The same dataset, bound to the crud of its offline screen (for the write gates). */
    public Dataset boundTo(Class<?> crud) {
      return new Dataset(
          definition, source, type, keyField, versionField, canCreateOffline, schema, origin, crud);
    }

    /**
     * Whether the caller may hold it: the source class's {@code @EyesOnly}, if any, admits them.
     */
    public boolean mayBeHeldBy(HttpRequest httpRequest) {
      var eyesOnly = findOnHierarchy(source.getClass(), EyesOnly.class);
      return eyesOnly == null || Authorizer.isAuthorized(eyesOnly, httpRequest);
    }

    /** Whether the source says who may hold the dataset. */
    boolean saysWhoHoldsIt() {
      return findOnHierarchy(source.getClass(), EyesOnly.class) != null;
    }
  }

  /**
   * The derived half: every {@link SyncSource} bean annotated {@link OfflineDataset}, then the
   * definitions of the {@link OfflineDatasetSupplier} beans (a later name replaces an earlier one).
   */
  @SuppressWarnings({"unchecked", "rawtypes"})
  public static Map<String, Dataset> derived() {
    var out = new LinkedHashMap<String, Dataset>();
    if (!MateuBeanProvider.isInitialized()) {
      return out;
    }
    for (SyncSource<?> source : MateuBeanProvider.getSingletonBeans(SyncSource.class)) {
      var annotation = findOnHierarchy(source.getClass(), OfflineDataset.class);
      if (annotation != null) {
        put(
            out,
            OfflineDatasetDefinition.of(annotation, source),
            "@OfflineDataset on " + userClass(source.getClass()).getName(),
            null);
      }
    }
    for (var supplier : MateuBeanProvider.getSingletonBeans(OfflineDatasetSupplier.class)) {
      var datasets = supplier.datasets();
      if (datasets != null) {
        for (var definition : datasets) {
          put(out, definition, userClass(supplier.getClass()).getName() + ".datasets()", null);
        }
      }
    }
    return out;
  }

  /** The class the app wrote ({@code Foo}, not a container's {@code Foo$$Proxy} subclass). */
  static Class<?> userClass(Class<?> type) {
    var c = type;
    while (c != null && c.getName().contains("$$") && c.getSuperclass() != null) {
      c = c.getSuperclass();
    }
    return c;
  }

  /** Adds {@code definition} (declared at {@code origin}) to {@code out}, replacing its name. */
  @SuppressWarnings("unchecked")
  static void put(
      Map<String, Dataset> out,
      OfflineDatasetDefinition definition,
      String origin,
      Class<?> boundCrud) {
    if (definition == null
        || definition.name() == null
        || definition.name().isBlank()
        || definition.source() == null) {
      return;
    }
    var source = (SyncSource<Object>) definition.source();
    var type = source.type();
    var rest = (Object) source instanceof RestSourceSyncSource r ? r : null;
    var keyField = rest != null ? rest.keyField() : keyFieldOf(type, definition.key());
    var keyType = fieldType(type, keyField);
    var canCreate =
        definition.direction() != SyncDirection.DOWN
            && (rest != null
                ? rest.binding().create() != null
                : keyType == String.class || keyType == UUID.class);
    if (rest == null
        && definition.direction() != SyncDirection.DOWN
        && !canCreate
        && WARNED.add(definition.name())) {
      log.warn(
          "Offline dataset {} ({}) cannot create records offline: its key is not a UUID (a String"
              + " or UUID field)",
          definition.name(),
          origin);
    }
    out.put(
        definition.name(),
        new Dataset(
            definition,
            source,
            type,
            keyField,
            rest != null ? null : versionFieldOf(type),
            canCreate,
            rest != null ? sha256("rest:" + rest.binding()) : schemaOf(type),
            origin,
            boundCrud));
  }

  /** The key field: the declared one, else {@code @PrimaryKey}, else {@code id}. */
  static String keyFieldOf(Class<?> type, String declared) {
    if (declared != null && !declared.isBlank()) {
      return declared;
    }
    if (type == null) {
      return "id";
    }
    for (Field field : getAllFields(type)) {
      if (MetaAnnotations.isPresent(field, PrimaryKey.class)) {
        return field.getName();
      }
    }
    return "id";
  }

  private static Class<?> fieldType(Class<?> type, String name) {
    if (type == null) {
      return null;
    }
    for (Field field : getAllFields(type)) {
      if (field.getName().equals(name)) {
        return field.getType();
      }
    }
    return null;
  }

  private static String versionFieldOf(Class<?> type) {
    if (type == null) {
      return null;
    }
    return io.mateu.core.infra.declarative.orchestrators.crud.OptimisticLock.versionField(type)
        .map(Field::getName)
        .orElse(null);
  }

  /** A hash of the record type's field names and types: a device's copy of another shape resets. */
  static String schemaOf(Class<?> type) {
    if (type == null) {
      return "";
    }
    var fields = new ArrayList<String>();
    for (Field field : getAllFields(type)) {
      if (Modifier.isStatic(field.getModifiers()) || field.isSynthetic()) {
        continue;
      }
      fields.add(field.getName() + ":" + field.getType().getSimpleName());
    }
    fields.sort(String::compareTo);
    return sha256(String.join(",", fields));
  }

  static String sha256(String text) {
    try {
      return HexFormat.of()
          .formatHex(
              MessageDigest.getInstance("SHA-256").digest(text.getBytes(StandardCharsets.UTF_8)));
    } catch (java.security.NoSuchAlgorithmException e) {
      throw new IllegalStateException(e);
    }
  }

  /** The annotation on the class or one of its superclasses (a proxy subclasses the bean). */
  static <A extends java.lang.annotation.Annotation> A findOnHierarchy(
      Class<?> type, Class<A> annotation) {
    for (Class<?> c = type; c != null && c != Object.class; c = c.getSuperclass()) {
      var found = MetaAnnotations.find(c, annotation);
      if (found != null) {
        return found;
      }
    }
    return null;
  }

  /** Forgets the one-time warnings (tests). */
  static void reset() {
    WARNED.clear();
  }
}
