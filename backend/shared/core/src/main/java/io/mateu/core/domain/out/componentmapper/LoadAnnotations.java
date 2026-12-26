package io.mateu.core.domain.out.componentmapper;

import io.mateu.core.infra.reflection.MetaAnnotations;
import io.mateu.uidl.data.FormField;
import io.mateu.uidl.data.Load;
import io.mateu.uidl.data.LoadBatch;
import io.mateu.uidl.data.LoadedPart;
import io.mateu.uidl.data.RestDataSource;
import io.mateu.uidl.fluent.Component;
import java.lang.reflect.AnnotatedElement;
import java.util.List;

/** The {@link Load} a field's {@code @Load} says. */
public final class LoadAnnotations {

  private LoadAnnotations() {}

  /** The load of a row's field: its column's. Null when it comes with the row. */
  public static Load ofColumn(AnnotatedElement field) {
    var a = MetaAnnotations.find(field, io.mateu.uidl.annotations.Load.class);
    if (a == null) {
      return null;
    }
    if (blank(a.batchKey())) {
      return load(a, sourceOf(a, a.itemsPath(), a.valuePath()), null);
    }
    return load(
        a,
        null,
        new LoadBatch(
            sourceOf(a, null, null),
            a.batchKey(),
            text(a.batchRowKey()),
            text(a.itemsPath()),
            text(a.valuePath())));
  }

  /** The load of a page's field. Null when it comes with the page. */
  public static Load ofPart(AnnotatedElement field) {
    var a = MetaAnnotations.find(field, io.mateu.uidl.annotations.Load.class);
    return a == null ? null : load(a, sourceOf(a, a.itemsPath(), a.valuePath()), null);
  }

  /** The component a page's field holds, loaded after the page when the field says so. */
  public static Component part(java.lang.reflect.Field field, Component component) {
    return part("", field, component);
  }

  /** The same, of a field inside a nested object: its name is the one its state has. */
  static Component part(String prefix, java.lang.reflect.Field field, Component component) {
    var load = component == null ? null : ofPart(field);
    return load == null || ofSection(field)
        ? component
        : new LoadedPart(named(prefix, field), component, load);
  }

  /** A data field of a form, loaded after the page when it says so. */
  static Component field(java.lang.reflect.Field field, Component drawn) {
    if (Component.class.isAssignableFrom(field.getType())) {
      return drawn; // what it holds is the part
    }
    return drawn instanceof FormField formField && ofPart(field) != null && !ofSection(field)
        ? new LoadedPart(formField.id(), formField, ofPart(field))
        : part(field, drawn);
  }

  /** The body of a section, loaded after the page when a field of it says so. */
  static Component section(String prefix, List<java.lang.reflect.Field> fields, Component body) {
    return fields.stream()
        .filter(LoadAnnotations::ofSection)
        .findFirst()
        .map(field -> (Component) new LoadedPart(named(prefix, field), body, ofPart(field)))
        .orElse(body);
  }

  private static String named(String prefix, java.lang.reflect.Field field) {
    return (prefix == null ? "" : prefix) + field.getName();
  }

  private static boolean ofSection(AnnotatedElement field) {
    var a = MetaAnnotations.find(field, io.mateu.uidl.annotations.Load.class);
    return a != null && a.section();
  }

  private static Load load(
      io.mateu.uidl.annotations.Load a, RestDataSource source, LoadBatch batch) {
    return new Load(
        source,
        text(a.action()),
        text(a.resultPath()),
        a.into().length == 0 ? null : List.of(a.into()),
        text(a.on()),
        text(a.placeholder()),
        a.placeholderCount() > 0 ? a.placeholderCount() : null,
        a.reloadAfter().length == 0 ? null : List.of(a.reloadAfter()),
        batch);
  }

  private static RestDataSource sourceOf(
      io.mateu.uidl.annotations.Load a, String itemsPath, String valuePath) {
    if (blank(a.source()) && blank(a.url())) {
      return null;
    }
    return RestDataSource.builder()
        .ref(a.source())
        .url(text(a.url()))
        .itemsPath(text(itemsPath))
        .valuePath(text(valuePath))
        .proxy(a.proxy())
        .build();
  }

  private static String text(String value) {
    return blank(value) ? null : value;
  }

  private static boolean blank(String value) {
    return value == null || value.isBlank();
  }
}
