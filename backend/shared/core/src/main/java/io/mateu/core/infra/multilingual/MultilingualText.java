package io.mateu.core.infra.multilingual;

import java.util.Map;

/** The one text of a multilingual value shown where there is room for one (a listing cell). */
public final class MultilingualText {

  private MultilingualText() {}

  /** The language the UI speaks to this caller (the one {@code AppDto.locale} carries), or null. */
  public static String uiLanguage(io.mateu.uidl.interfaces.HttpRequest httpRequest) {
    String tag = null;
    try {
      if (io.mateu.uidl.di.MateuBeanProvider.isInitialized()) {
        var translator =
            io.mateu.uidl.di.MateuBeanProvider.getSingletonBean(
                io.mateu.uidl.interfaces.Translator.class);
        tag = translator != null ? translator.locale(httpRequest) : null;
      }
    } catch (RuntimeException noTranslator) {
      // no translator: the configured locale decides
    }
    if (tag == null || tag.isBlank()) {
      tag = io.mateu.core.infra.ConfiguredLocale.tag();
    }
    return tag == null || tag.isBlank() ? null : tag.trim();
  }

  /**
   * The text in {@code language} (the UI's; its primary subtag matches too), else the first one
   * with a text, else empty.
   */
  public static String preferred(Map<?, ?> values, String language) {
    if (values == null || values.isEmpty()) {
      return "";
    }
    if (language != null && !language.isBlank()) {
      var wanted = language.trim();
      var exact = textOf(values.get(wanted));
      if (!exact.isBlank()) {
        return exact;
      }
      var primary = primary(wanted);
      for (var entry : values.entrySet()) {
        if (entry.getKey() != null
            && primary.equalsIgnoreCase(primary(entry.getKey().toString()))) {
          var text = textOf(entry.getValue());
          if (!text.isBlank()) {
            return text;
          }
        }
      }
    }
    for (var value : values.values()) {
      var text = textOf(value);
      if (!text.isBlank()) {
        return text;
      }
    }
    return "";
  }

  private static String primary(String tag) {
    var cut = tag.indexOf('-') >= 0 ? tag.indexOf('-') : tag.indexOf('_');
    return cut < 0 ? tag : tag.substring(0, cut);
  }

  private static String textOf(Object value) {
    return value == null ? "" : value.toString();
  }
}
