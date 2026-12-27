package io.mateu.core.domain.out.componentmapper;

/**
 * The id prefix of a nested form's fields and actions: the path of the fields that hold it, each
 * followed by {@code -} ({@code conditions-prices-}). A nested form inside a nested form used to
 * get {@code conditions--prices-} (the parent prefix already ends with {@code -}), which named
 * fields the flattened state never carries ({@code conditions-prices-rateCode}) and actions nobody
 * advertised.
 */
public final class NestedPrefixes {

  /**
   * The prefix of the nested form held by the field {@code fieldName} of a form at {@code prefix}.
   */
  public static String child(String prefix, String fieldName) {
    if (prefix == null || prefix.isEmpty()) {
      return fieldName + "-";
    }
    return (prefix.endsWith("-") ? prefix : prefix + "-") + fieldName + "-";
  }

  /**
   * Whether {@code field} is drawn as a nested form (a sub-form card, or the fields of an
   * {@code @Inline} one): a plain data object, not a value, a collection, a component or a
   * dependency. Its fields are the page's fields under {@link #child}, validated with the page at
   * any depth.
   */
  public static boolean isNestedForm(java.lang.reflect.Field field) {
    return !field.getType().isRecord() && isNestedForm(field, field.getType());
  }

  /** The same, of the class of what the field holds; a record is drawn as one too. */
  static boolean isNestedForm(java.lang.reflect.Field field, Class<?> type) {
    return !java.lang.reflect.Modifier.isStatic(field.getModifiers())
        && !type.isPrimitive()
        && !type.isInterface()
        && !type.isEnum()
        && !type.isArray()
        && !io.mateu.core.domain.BasicTypeChecker.isBasic(type)
        && !java.util.Collection.class.isAssignableFrom(type)
        && !java.util.Map.class.isAssignableFrom(type)
        && !io.mateu.uidl.fluent.Component.class.isAssignableFrom(type)
        && !io.mateu.uidl.interfaces.ComponentTreeSupplier.class.isAssignableFrom(type)
        && !io.mateu.core.infra.reflection.read.HolderFieldChecker.isNonDataHolder(field)
        && !injected(field)
        && type.getName().indexOf('.') > 0
        && !type.getName().startsWith("io.mateu.uidl.")
        && !type.getName().startsWith("io.mateu.dtos.")
        && !type.getName().startsWith("java.")
        && !type.getName().startsWith("javax.")
        && !type.getName().startsWith("jakarta.")
        && !io.mateu.core.infra.reflection.MetaAnnotations.isPresent(
            field, io.mateu.uidl.annotations.Searchable.class)
        && !io.mateu.core.infra.reflection.MetaAnnotations.isPresent(
            field, io.mateu.uidl.annotations.Lookup.class)
        && !io.mateu.core.infra.reflection.MetaAnnotations.isPresent(
            field, io.mateu.uidl.annotations.Composition.class);
  }

  /** A dependency the container fills ({@code @Inject}, {@code @Autowired}…), never a form. */
  private static boolean injected(java.lang.reflect.Field field) {
    for (var annotation : field.getAnnotations()) {
      var name = annotation.annotationType().getSimpleName();
      if ("Inject".equals(name) || "Autowired".equals(name) || "Resource".equals(name)) {
        return true;
      }
    }
    return false;
  }

  private NestedPrefixes() {}
}
