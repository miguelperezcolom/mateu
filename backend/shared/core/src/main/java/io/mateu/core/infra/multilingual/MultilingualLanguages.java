package io.mateu.core.infra.multilingual;

import io.mateu.core.infra.MateuSettings;
import io.mateu.core.infra.reflection.MetaAnnotations;
import io.mateu.uidl.annotations.Multilingual;
import io.mateu.uidl.di.MateuBeanProvider;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.LanguagesSupplier;
import java.lang.reflect.Field;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashSet;
import java.util.List;

/**
 * The languages of a multilingual field: its own ({@code @Multilingual(languages)}), else the
 * application's ({@link LanguagesSupplier} bean, else the {@code mateu.languages} setting), else
 * English. Trimmed, without blanks or repeats; the first one is the main (required) one.
 */
public final class MultilingualLanguages {

  public static final String SETTING = "mateu.languages";

  private MultilingualLanguages() {}

  /** The languages of a {@code @Multilingual} field. */
  public static List<String> of(Field field, HttpRequest httpRequest) {
    var annotation = MetaAnnotations.find(field, Multilingual.class);
    return resolve(
        annotation == null ? List.of() : Arrays.asList(annotation.languages()), httpRequest);
  }

  /** The declared languages, else the application's, else English. */
  public static List<String> resolve(List<String> declared, HttpRequest httpRequest) {
    var own = clean(declared);
    if (!own.isEmpty()) {
      return own;
    }
    var supplied = supplied(httpRequest);
    if (!supplied.isEmpty()) {
      return supplied;
    }
    var configured = MateuSettings.get(SETTING);
    if (configured != null) {
      var fromSetting = clean(Arrays.asList(configured.split(",")));
      if (!fromSetting.isEmpty()) {
        return fromSetting;
      }
    }
    return List.of("en");
  }

  /** A comma list, as the field's {@code languages} attribute carries it. */
  public static List<String> parse(String commaList) {
    return commaList == null ? List.of() : clean(Arrays.asList(commaList.split(",")));
  }

  private static List<String> supplied(HttpRequest httpRequest) {
    try {
      if (!MateuBeanProvider.isInitialized()) {
        return List.of();
      }
      for (var supplier : MateuBeanProvider.getSingletonBeans(LanguagesSupplier.class)) {
        var languages = clean(supplier.languages(httpRequest));
        if (!languages.isEmpty()) {
          return languages;
        }
      }
    } catch (RuntimeException noContainer) {
      // before Mateu has booted (or a container that cannot list beans): the setting decides
    }
    return List.of();
  }

  private static List<String> clean(List<String> languages) {
    if (languages == null) {
      return List.of();
    }
    var cleaned = new LinkedHashSet<String>();
    for (var language : languages) {
      if (language != null && !language.isBlank()) {
        cleaned.add(language.trim());
      }
    }
    return new ArrayList<>(cleaned);
  }
}
