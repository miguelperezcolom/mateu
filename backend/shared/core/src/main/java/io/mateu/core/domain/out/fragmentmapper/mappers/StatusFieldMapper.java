package io.mateu.core.domain.out.fragmentmapper.mappers;

import static io.mateu.core.infra.reflection.read.ValueProvider.getValue;
import static io.mateu.uidl.Humanizer.toUpperCaseFirst;

import io.mateu.core.infra.reflection.MetaAnnotations;
import io.mateu.uidl.annotations.Status;
import io.mateu.uidl.annotations.StatusMapping;
import io.mateu.uidl.data.StatusType;
import java.lang.reflect.Field;
import java.util.HashMap;
import java.util.Map;

final class StatusFieldMapper {

  static Object mapStatusValue(
      Field field, Object item, io.mateu.uidl.interfaces.HttpRequest httpRequest) {
    var ann = MetaAnnotations.find(field, Status.class);
    Map<String, StatusType> mapping = new HashMap<>();
    for (StatusMapping statusMapping : ann.mappings()) {
      mapping.put(statusMapping.from(), statusMapping.to());
    }
    StatusType defaultType = ann.defaultStatus();
    var fieldValue = getValue(field, item);
    var value = io.mateu.core.domain.SaidText.of(fieldValue, httpRequest);
    if (value == null) return null;
    var message = toUpperCaseFirst(value);
    return new io.mateu.uidl.data.Status(mapping.getOrDefault(value, defaultType), message, value);
  }

  private StatusFieldMapper() {}
}
