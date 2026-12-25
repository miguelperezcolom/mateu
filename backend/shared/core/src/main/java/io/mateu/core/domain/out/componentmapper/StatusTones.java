package io.mateu.core.domain.out.componentmapper;

import io.mateu.core.infra.reflection.MetaAnnotations;
import io.mateu.uidl.annotations.Status;
import io.mateu.uidl.annotations.StatusMapping;
import io.mateu.uidl.data.StatusType;
import java.lang.reflect.Field;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * The tones of a {@code @Status} field as the wire says them (value → success | warning | danger |
 * info | neutral): each mapping's, and for an enum every other constant in the default tone, so a
 * read-only form paints the badge as the listing column next to it does.
 */
final class StatusTones {

  static boolean declares(Field field) {
    return MetaAnnotations.isPresent(field, Status.class);
  }

  static Map<String, String> of(Field field) {
    var ann = MetaAnnotations.find(field, Status.class);
    Map<String, String> tones = new LinkedHashMap<>();
    if (field.getType().isEnum()) {
      for (Object constant : field.getType().getEnumConstants()) {
        tones.put(constant.toString(), toneOf(ann.defaultStatus()));
      }
    }
    for (StatusMapping mapping : ann.mappings()) {
      tones.put(mapping.from(), toneOf(mapping.to()));
    }
    return tones;
  }

  static String toneOf(StatusType type) {
    return switch (type) {
      case SUCCESS -> "success";
      case WARNING -> "warning";
      case DANGER -> "danger";
      case INFO -> "info";
      case NONE -> "neutral";
    };
  }

  private StatusTones() {}
}
