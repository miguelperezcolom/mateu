package io.mateu.core.infra.declarative.orchestrators.crud;

import static io.mateu.core.infra.reflection.read.ValueProvider.getValue;

import io.mateu.uidl.data.Option;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.LookupLabelSupplier;
import java.lang.reflect.Field;
import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

final class LookupFieldDataWriter {

  static void writeField(
      Field field,
      Object item,
      LookupLabelSupplier labelSupplier,
      Map<String, Object> data,
      HttpRequest httpRequest) {
    // @Lookup without label= and the view is no LookupLabelSupplier: fall back to the raw id.
    var labels =
        labelSupplier != null
            ? labelSupplier
            : (LookupLabelSupplier) (fieldName, id, request) -> String.valueOf(id);
    if (Collection.class.isAssignableFrom(field.getType())) {
      var options = new ArrayList<Option>();
      var ids = (Collection<?>) getValue(field, item);
      if (ids != null) {
        ids.forEach(
            id -> {
              if (isNoId(id, httpRequest)) {
                return;
              }
              var label = labels.label(field.getName(), id, httpRequest);
              if (label != null) {
                options.add(new Option(id, label));
              }
            });
      }
      if (!options.isEmpty()) {
        data.put(
            field.getName() + "-label",
            options.stream().map(Option::label).collect(Collectors.joining(", ")));
        data.put(field.getName(), new io.mateu.uidl.data.Page<>("xxxx", 1, 0, 1, options));
      }
    } else {
      var id = getValue(field, item);
      if (id != null && !isNoId(id, httpRequest)) {
        var label = labels.label(field.getName(), id, httpRequest);
        if (label != null) {
          data.put(field.getName() + "-label", label);
          data.put(
              field.getName(),
              new io.mateu.uidl.data.Page<>(label, 1, 0, 1, List.of(new Option(id, label))));
        }
      }
    }
  }

  /**
   * An object with fields the caller may not read is no id: as one, it went out whole. Its form
   * draws it.
   */
  private static boolean isNoId(Object value, io.mateu.uidl.interfaces.HttpRequest httpRequest) {
    return value != null
        && io.mateu.core.domain.FieldAccess.restrictsReading(value.getClass(), httpRequest);
  }

  private LookupFieldDataWriter() {}
}
