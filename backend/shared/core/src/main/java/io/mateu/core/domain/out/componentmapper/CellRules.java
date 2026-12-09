package io.mateu.core.domain.out.componentmapper;

import io.mateu.core.infra.reflection.MetaAnnotations;

/**
 * What a listing column or row declares about drawing its cells (wave 1 §2): icons by value
 * ({@code @IconFor}) and tone rules ({@code @ToneWhen}).
 */
public final class CellRules {

  private CellRules() {}

  /** The {@code @ToneWhen} rules of an annotated element (a row field or the row class). */
  public static java.util.List<io.mateu.uidl.data.ToneRule> toneRulesOf(
      java.lang.reflect.AnnotatedElement element) {
    if (element == null) return null;
    var rules = new java.util.ArrayList<io.mateu.uidl.data.ToneRule>();
    var many = MetaAnnotations.find(element, io.mateu.uidl.annotations.ToneWhens.class);
    if (many != null) {
      for (var rule : many.value())
        rules.add(new io.mateu.uidl.data.ToneRule(rule.expr(), rule.tone()));
    } else {
      var one = MetaAnnotations.find(element, io.mateu.uidl.annotations.ToneWhen.class);
      if (one != null) rules.add(new io.mateu.uidl.data.ToneRule(one.expr(), one.tone()));
    }
    return rules.isEmpty() ? null : rules;
  }

  /** The {@code @IconFor} icons of a row field (value → icon), or null. */
  public static java.util.Map<String, io.mateu.uidl.data.IconSpec> iconsOf(
      java.lang.reflect.Field field) {
    if (field == null) return null;
    var icons = new java.util.LinkedHashMap<String, io.mateu.uidl.data.IconSpec>();
    var many = MetaAnnotations.find(field, io.mateu.uidl.annotations.IconCell.class);
    var each =
        many != null
            ? many.value()
            : MetaAnnotations.isPresent(field, io.mateu.uidl.annotations.IconFor.class)
                ? new io.mateu.uidl.annotations.IconFor[] {
                  MetaAnnotations.find(field, io.mateu.uidl.annotations.IconFor.class)
                }
                : new io.mateu.uidl.annotations.IconFor[0];
    for (var icon : each) {
      icons.put(
          icon.value(),
          new io.mateu.uidl.data.IconSpec(
              icon.icon(),
              icon.tone().isBlank() ? null : icon.tone(),
              icon.label().isBlank() ? null : icon.label()));
    }
    return icons.isEmpty() ? null : icons;
  }
}
