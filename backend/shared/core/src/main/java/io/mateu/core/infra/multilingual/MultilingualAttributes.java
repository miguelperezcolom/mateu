package io.mateu.core.infra.multilingual;

import io.mateu.uidl.data.FieldStereotype;
import io.mateu.uidl.data.FormField;
import io.mateu.uidl.interfaces.HttpRequest;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * The attributes a multilingual field carries on the wire: {@code languages} (a comma list, the
 * main one first) — the declared ones, else the application's for this request — and, for an
 * EDITABLE field of the view itself while a {@link io.mateu.uidl.interfaces.TextTranslator} is
 * registered, {@code translateActionId} ({@code translate-<field>}, answered by the translate
 * runner). Declared {@code multiline}/{@code autoTranslate}/{@code translatable} travel as written.
 */
public final class MultilingualAttributes {

  public static final String ACTION_PREFIX = "translate-";

  private MultilingualAttributes() {}

  /** The field's attributes ({@code declared}: what the mapper holds so far), with ours. */
  public static Map<String, String> of(
      FormField field, Map<String, String> declared, HttpRequest httpRequest) {
    if (field.stereotype() != FieldStereotype.multilingual) {
      return declared;
    }
    return of(field, declared, httpRequest, !TextTranslators.registered().isEmpty());
  }

  static Map<String, String> of(
      FormField field,
      Map<String, String> declared,
      HttpRequest httpRequest,
      boolean canTranslate) {
    if (field.stereotype() != FieldStereotype.multilingual) {
      return declared;
    }
    var attributes = new LinkedHashMap<String, String>();
    if (declared != null) {
      attributes.putAll(declared);
    }
    var languages =
        MultilingualLanguages.resolve(
            MultilingualLanguages.parse(attributes.get("languages")), httpRequest);
    attributes.put("languages", String.join(",", languages));
    if (canTranslate
        && !field.readOnly()
        && languages.size() > 1
        && !"false".equals(attributes.get("translatable"))
        && field.id() != null
        // a nested form's field ("address-description"): the runner answers the view's own only
        && !field.id().contains("-")) {
      attributes.put("translateActionId", ACTION_PREFIX + field.id());
    }
    return attributes;
  }
}
