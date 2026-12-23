package io.mateu.core.infra.multilingual;

import static io.mateu.core.infra.reflection.read.AllFieldsProvider.getAllFields;

import io.mateu.core.application.runaction.RunActionCommand;
import io.mateu.core.domain.FieldAccess;
import io.mateu.core.domain.act.ActionRunner;
import io.mateu.core.infra.reflection.MetaAnnotations;
import io.mateu.uidl.UserFacingException;
import io.mateu.uidl.annotations.Multilingual;
import io.mateu.uidl.data.Data;
import io.mateu.uidl.interfaces.HttpRequest;
import jakarta.inject.Named;
import jakarta.inject.Singleton;
import java.lang.reflect.Field;
import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import reactor.core.publisher.Flux;

/**
 * {@code translate-<field>}: the machine translation of a multilingual field's text. Parameters
 * {@code _text} (what was written), {@code _from} (its language) and {@code _targets} (the
 * languages to fill, a list or a comma list); the answer is {@code Data{_translations: {language →
 * text}}} — only the translations: the CLIENT merges them into the value, so a text typed while the
 * call was out is never overwritten by the server.
 *
 * <p>Answers only a {@code @Multilingual} field of the view that offers translation, that the
 * caller may write, while a {@link io.mateu.uidl.interfaces.TextTranslator} is registered; the
 * targets are cut to the field's languages. Anything else is refused like an unknown action.
 */
@Named
@Singleton
public class TranslateFieldActionRunner implements ActionRunner {

  public static final String RESULT_KEY = "_translations";

  @Override
  public int priority() {
    return 100;
  }

  @Override
  public boolean supports(Object instance, String actionId, HttpRequest httpRequest) {
    return instance != null
        && actionId != null
        && actionId.startsWith(MultilingualAttributes.ACTION_PREFIX)
        && fieldOf(instance, actionId.substring(MultilingualAttributes.ACTION_PREFIX.length()))
            != null;
  }

  @Override
  public Flux<?> run(Object instance, RunActionCommand command) {
    var httpRequest = command.httpRequest();
    var field =
        fieldOf(
            instance, command.actionId().substring(MultilingualAttributes.ACTION_PREFIX.length()));
    var translator = TextTranslators.first();
    if (field == null
        || translator.isEmpty()
        || !MetaAnnotations.find(field, Multilingual.class).translatable()
        || !FieldAccess.mayWrite(instance, field, httpRequest)) {
      throw io.mateu.core.application.security.ActionMethods.noSuchAction(
          instance.getClass(), command.actionId());
    }
    var parameters = httpRequest.runActionRq().parameters();
    var text = stringOf(parameters == null ? null : parameters.get("_text"));
    var from = stringOf(parameters == null ? null : parameters.get("_from"));
    var languages = MultilingualLanguages.of(field, httpRequest);
    if (from.isBlank() || !languages.contains(from)) {
      throw new UserFacingException("Unknown language: " + from);
    }
    var targets = new ArrayList<String>();
    for (var target : listOf(parameters == null ? null : parameters.get("_targets"))) {
      if (languages.contains(target) && !target.equals(from) && !targets.contains(target)) {
        targets.add(target);
      }
    }
    if (targets.isEmpty()) {
      targets.addAll(languages.stream().filter(l -> !l.equals(from)).toList());
    }
    var translations = new LinkedHashMap<String, String>();
    if (!text.isBlank() && !targets.isEmpty()) {
      var answer = translator.get().translate(text, from, List.copyOf(targets), httpRequest);
      if (answer != null) {
        answer.forEach(
            (language, translated) -> {
              if (targets.contains(language) && translated != null) {
                translations.put(language, translated);
              }
            });
      }
    }
    return Flux.just(new Data(Map.of(RESULT_KEY, translations)));
  }

  static Field fieldOf(Object instance, String name) {
    if (name == null || name.isBlank()) {
      return null;
    }
    for (var field : getAllFields(instance.getClass())) {
      if (field.getName().equals(name) && MetaAnnotations.isPresent(field, Multilingual.class)) {
        return field;
      }
    }
    return null;
  }

  private static String stringOf(Object value) {
    return value == null ? "" : value.toString().trim();
  }

  private static List<String> listOf(Object value) {
    var list = new ArrayList<String>();
    if (value instanceof Collection<?> collection) {
      collection.forEach(v -> addTrimmed(list, v));
    } else if (value != null) {
      for (var part : value.toString().split(",")) {
        addTrimmed(list, part);
      }
    }
    return list;
  }

  private static void addTrimmed(List<String> list, Object value) {
    if (value != null && !value.toString().isBlank()) {
      list.add(value.toString().trim());
    }
  }
}
