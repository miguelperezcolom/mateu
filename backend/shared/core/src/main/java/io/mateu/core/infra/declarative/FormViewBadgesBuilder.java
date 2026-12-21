package io.mateu.core.infra.declarative;

import static io.mateu.core.domain.out.componentmapper.FieldMetadataExtractor.getLabel;
import static io.mateu.core.infra.reflection.read.AllEditableFieldsProvider.getAllEditableFields;

import io.mateu.core.domain.out.componentmapper.KeyFigures;
import io.mateu.core.domain.out.componentmapper.ReflectionPageMapper;
import io.mateu.core.domain.out.componentmapper.Tones;
import io.mateu.core.infra.reflection.MetaAnnotations;
import io.mateu.core.infra.reflection.read.ValueProvider;
import io.mateu.uidl.data.Amount;
import io.mateu.uidl.data.Badge;
import io.mateu.uidl.data.KPI;
import io.mateu.uidl.data.Status;
import io.mateu.uidl.interfaces.HeaderBadgesSupplier;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.ModelSupplier;
import java.lang.reflect.Field;
import java.util.List;
import java.util.Objects;

final class FormViewBadgesBuilder {

  static List<KPI> createKpis(Object instance) {
    var page = instance;
    if (instance instanceof ModelSupplier modelSupplier) {
      instance = modelSupplier.model();
    }
    return getAllEditableFields(instance.getClass()).stream()
        .filter(field -> MetaAnnotations.isPresent(field, io.mateu.uidl.annotations.KPI.class))
        .map(
            field ->
                KPI.builder()
                    .title(getLabel(field))
                    .text(getKpiText(field))
                    .tone(Tones.of(page, field.getName()))
                    .dataType(KeyFigures.typeOf(field))
                    .locale(
                        Amount.class.equals(field.getType())
                            ? "${state." + field.getName() + ".locale}"
                            : null)
                    .build())
        .toList();
  }

  static List<Badge> createBadges(Object instance) {
    if (instance instanceof ModelSupplier modelSupplier) {
      instance = modelSupplier.model();
    }
    var model = instance;
    return getAllEditableFields(instance.getClass()).stream()
        .filter(field -> Status.class.equals(field.getType()))
        // A Status left null means "no badge here" (e.g. a badge that applies to only some
        // records).
        // Rendering it anyway showed the unresolved template — ${state.<field>.message} — as text.
        .filter(field -> ValueProvider.getValue(field, model) != null)
        .map(FormViewBadgesBuilder::mapStatusToBadge)
        .filter(Objects::nonNull)
        .toList();
  }

  /**
   * A record's header chips, by the one rule every page follows. Before, a record opened from a
   * listing only got its {@code Status} fields: {@code @BadgeInHeader} and {@code
   * HeaderBadgesSupplier} were left out, and the annotated field was shown nowhere.
   */
  static List<Badge> createBadges(Object instance, HttpRequest httpRequest) {
    // a wrapper that says its own badges is asked itself
    var model =
        instance instanceof ModelSupplier modelSupplier
                && !(instance instanceof HeaderBadgesSupplier)
            ? modelSupplier.model()
            : instance;
    return ReflectionPageMapper.getPageBadges(model, httpRequest);
  }

  private static String getKpiText(Field field) {
    if (Amount.class.equals(field.getType())) {
      return "${state." + field.getName() + ".value} ${state." + field.getName() + ".currency}";
    }
    return "${state." + field.getName() + "}";
  }

  private static Badge mapStatusToBadge(Field field) {
    return Badge.builder()
        .text("${state." + field.getName() + ".message}")
        .color("${state." + field.getName() + ".type}")
        .build();
  }
}
