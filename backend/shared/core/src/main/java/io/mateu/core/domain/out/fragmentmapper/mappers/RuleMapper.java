package io.mateu.core.domain.out.fragmentmapper.mappers;

import static io.mateu.core.infra.reflection.read.AllFieldsProvider.getAllFields;
import static io.mateu.core.infra.reflection.read.AllMethodsProvider.getAllMethods;

import io.mateu.core.domain.Authorizer;
import io.mateu.core.infra.reflection.MetaAnnotations;
import io.mateu.dtos.RuleActionDto;
import io.mateu.dtos.RuleDto;
import io.mateu.dtos.RuleFieldAttributeDto;
import io.mateu.dtos.RuleResultDto;
import io.mateu.uidl.annotations.Disabled;
import io.mateu.uidl.annotations.DisabledUnless;
import io.mateu.uidl.annotations.Hidden;
import io.mateu.uidl.annotations.Rule;
import io.mateu.uidl.data.RuleAction;
import io.mateu.uidl.data.RuleFieldAttribute;
import io.mateu.uidl.data.RuleResult;
import io.mateu.uidl.interfaces.DisabledSupplier;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.RuleSupplier;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

public class RuleMapper {

  public static List<RuleDto> mapRules(Object serverSideObject, HttpRequest httpRequest) {
    return createRules(serverSideObject, httpRequest).stream().map(RuleMapper::mapToRule).toList();
  }

  public static List<io.mateu.uidl.data.Rule> createRules(
      Object serverSideObject, HttpRequest httpRequest) {
    var viewClass = serverSideObject.getClass();
    List<io.mateu.uidl.data.Rule> rules = new ArrayList<>();
    rules.addAll(
        Arrays.stream(viewClass.getAnnotationsByType(Rule.class))
            .map(RuleMapper::mapToRule)
            .toList());
    getAllFields(viewClass).stream()
        .filter(field -> MetaAnnotations.isPresent(field, Disabled.class))
        .forEach(
            field ->
                rules.add(
                    io.mateu.uidl.data.Rule.builder()
                        .filter("true")
                        .action(RuleAction.SetDataValue)
                        .fieldName(field.getName())
                        .fieldAttribute(RuleFieldAttribute.disabled)
                        // @Disabled("state.x != 'Y'") disables while the expression holds; a bare
                        // @Disabled always does. The expression used to be dropped (always "true").
                        .expression(disabledExpression(MetaAnnotations.find(field, Disabled.class)))
                        .result(RuleResult.Continue)
                        .build()));
    getAllFields(viewClass).stream()
        .filter(
            field ->
                MetaAnnotations.isPresent(field, DisabledUnless.class)
                    && !Authorizer.isAuthorized(
                        MetaAnnotations.find(field, DisabledUnless.class), httpRequest))
        .forEach(
            field ->
                rules.add(
                    io.mateu.uidl.data.Rule.builder()
                        .filter("true")
                        .action(RuleAction.SetDataValue)
                        .fieldName(field.getName())
                        .fieldAttribute(RuleFieldAttribute.disabled)
                        .expression("true")
                        .result(RuleResult.Continue)
                        .build()));
    if (serverSideObject instanceof DisabledSupplier disabledSupplier) {
      getAllFields(viewClass).stream()
          .filter(field -> disabledSupplier.isDisabled(field.getName(), httpRequest))
          .forEach(
              field ->
                  rules.add(
                      io.mateu.uidl.data.Rule.builder()
                          .filter("true")
                          .action(RuleAction.SetDataValue)
                          .fieldName(field.getName())
                          .fieldAttribute(RuleFieldAttribute.disabled)
                          .expression("true")
                          .result(RuleResult.Continue)
                          .build()));
    }
    getAllFields(viewClass).stream()
        .filter(
            field ->
                MetaAnnotations.isPresent(field, Hidden.class)
                    && !MetaAnnotations.find(field, Hidden.class).value().isEmpty())
        .forEach(
            field ->
                rules.add(
                    io.mateu.uidl.data.Rule.builder()
                        .filter("true")
                        .action(RuleAction.SetDataValue)
                        .fieldName(field.getName())
                        .fieldAttribute(RuleFieldAttribute.hidden)
                        .expression(MetaAnnotations.find(field, Hidden.class).value())
                        .result(RuleResult.Continue)
                        .build()));
    getAllMethods(viewClass).stream()
        .filter(
            method ->
                MetaAnnotations.isPresent(method, Hidden.class)
                    && !MetaAnnotations.find(method, Hidden.class).value().isEmpty())
        .forEach(
            method ->
                rules.add(
                    io.mateu.uidl.data.Rule.builder()
                        .filter("true")
                        .action(RuleAction.SetDataValue)
                        .fieldName(method.getName())
                        .fieldAttribute(RuleFieldAttribute.hidden)
                        .expression(MetaAnnotations.find(method, Hidden.class).value())
                        .result(RuleResult.Continue)
                        .build()));
    ListFieldRuleCollector.addListFieldRules(viewClass, rules);
    if (serverSideObject instanceof RuleSupplier ruleSupplier) {
      rules.addAll(
          ruleSupplier.rules().stream()
              .map(
                  rule ->
                      io.mateu.uidl.data.Rule.builder()
                          .filter(rule.filter())
                          .action(RuleAction.valueOf(rule.action().name()))
                          .fieldAttribute(rule.fieldAttribute())
                          .fieldName(rule.fieldName())
                          .value(rule.value())
                          .expression(rule.expression())
                          .result(rule.result())
                          .actionId(rule.actionId())
                          .build())
              .toList());
    }
    pinFieldRuleOverrides(viewClass, httpRequest, rules);
    return rules;
  }

  /**
   * A field rule by scope ({@code FieldOverrideStore}) wins over the view's own client rules: when
   * one of them also drives the {@code required} or {@code hidden} of an overridden field, a rule
   * pinning the override is appended LAST, so the dynamic rule cannot flip it back in the browser.
   * With no competing rule nothing is added (the render already carries the override).
   */
  static void pinFieldRuleOverrides(
      Class<?> viewClass, HttpRequest httpRequest, List<io.mateu.uidl.data.Rule> rules) {
    if (rules.isEmpty()) {
      return;
    }
    var overrides = io.mateu.core.domain.FieldRuleOverrides.forView(viewClass, httpRequest);
    if (overrides.isEmpty()) {
      return;
    }
    var pins = new ArrayList<io.mateu.uidl.data.Rule>();
    overrides.forEach(
        (fieldId, override) -> {
          if (override.required() != null && drives(rules, fieldId, RuleFieldAttribute.required)) {
            pins.add(pin(fieldId, RuleFieldAttribute.required, override.required()));
          }
          if (override.visible() != null && drives(rules, fieldId, RuleFieldAttribute.hidden)) {
            pins.add(pin(fieldId, RuleFieldAttribute.hidden, !override.visible()));
          }
        });
    rules.addAll(pins);
  }

  private static boolean drives(
      List<io.mateu.uidl.data.Rule> rules, String fieldId, RuleFieldAttribute attribute) {
    for (var rule : rules) {
      if (rule.fieldAttribute() == attribute
          && rule.fieldName() != null
          && Arrays.stream(rule.fieldName().split(","))
              .map(String::trim)
              .anyMatch(fieldId::equals)) {
        return true;
      }
    }
    return false;
  }

  private static io.mateu.uidl.data.Rule pin(
      String fieldId, RuleFieldAttribute attribute, boolean value) {
    return io.mateu.uidl.data.Rule.builder()
        .filter("true")
        .action(RuleAction.SetDataValue)
        .fieldName(fieldId)
        .fieldAttribute(attribute)
        .expression(String.valueOf(value))
        .result(RuleResult.Continue)
        .build();
  }

  static String disabledExpression(Disabled disabled) {
    return disabled == null || disabled.value().isBlank() ? "true" : disabled.value();
  }

  public static io.mateu.uidl.data.Rule mapToRule(Rule annotation) {
    return io.mateu.uidl.data.Rule.builder()
        .filter(annotation.filter())
        .action(annotation.action())
        .fieldName(annotation.fieldName())
        .fieldAttribute(annotation.fieldAttribute())
        .value(annotation.value())
        .expression(annotation.expression())
        .result(annotation.result())
        .actionId(annotation.actionId())
        .build();
  }

  public static RuleDto mapToRule(io.mateu.uidl.data.Rule rule) {
    return RuleDto.builder()
        .filter(rule.filter())
        .action(
            rule.action() != null
                ? RuleActionDto.valueOf(rule.action().name())
                : RuleActionDto.RunAction)
        .fieldName(rule.fieldName())
        .fieldAttribute(
            rule.fieldAttribute() != null
                ? RuleFieldAttributeDto.valueOf(rule.fieldAttribute().name())
                : null)
        .value(rule.value())
        .expression(rule.expression())
        .result(rule.result() != null ? RuleResultDto.valueOf(rule.result().name()) : null)
        .actionId(rule.actionId())
        .build();
  }
}
