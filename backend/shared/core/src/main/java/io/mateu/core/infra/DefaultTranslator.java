package io.mateu.core.infra;

import io.mateu.core.application.i18n.TranslationRegistry;
import io.mateu.uidl.di.MateuBeanProvider;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.Translator;
import jakarta.inject.Named;
import jakarta.inject.Singleton;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.MissingResourceException;
import java.util.ResourceBundle;
import java.util.Set;

/**
 * The translator used when the app provides none. Two catalogues, in order: the app's translation
 * files ({@code type: Translations} / {@code specs/ui/translations/<locale>.yaml}, via {@link
 * TranslationRegistry}) — {@code ${i18n.key}} expressions inside the text, or the whole text when
 * it IS a key there — and then a {@code messages} {@link ResourceBundle}, as before.
 */
@Named
@Singleton
public class DefaultTranslator implements Translator {

  private final TranslationRegistry translations;

  @jakarta.inject.Inject
  public DefaultTranslator(TranslationRegistry translations) {
    this.translations = translations;
  }

  public DefaultTranslator() {
    this(new TranslationRegistry());
  }

  @Override
  public String translate(String text, HttpRequest httpRequest) {
    if (text == null || text.isBlank()) return text;
    if (TranslationRegistry.isRaw(httpRequest)) return text;
    var tag = locale(httpRequest);
    if (text.contains("i18n.")) {
      text = translations.interpolate(text, tag);
    }
    if (translations.hasTranslations()) {
      var asKey = translations.message(text, tag);
      if (asKey != null) {
        return asKey;
      }
    }
    Locale locale = resolveLocale(httpRequest);
    try {
      // without the JVM-default fallback: a request in a language the app has no bundle for gets
      // the base bundle, never the server machine's language
      ResourceBundle bundle =
          ResourceBundle.getBundle(
              "messages",
              locale,
              ResourceBundle.Control.getNoFallbackControl(ResourceBundle.Control.FORMAT_DEFAULT));
      if (bundle.containsKey(text)) {
        return bundle.getString(text);
      }
    } catch (MissingResourceException ignored) {
    }
    return text;
  }

  /**
   * The app's pinned language ({@code mateu.locale}) when it is set, else the request's first
   * {@code Accept-Language} tag, or null when it sends none.
   */
  @Override
  public String locale(HttpRequest httpRequest) {
    if (httpRequest == null) return null;
    var configured = ConfiguredLocale.tag();
    if (configured != null) return configured;
    String acceptLanguage = httpRequest.getHeaderValue("Accept-Language");
    if (acceptLanguage == null || acceptLanguage.isBlank()) return null;
    String tag = acceptLanguage.split(",")[0].trim().split(";")[0].trim();
    if (tag.isEmpty() || "*".equals(tag)) return null;
    return Locale.forLanguageTag(tag).toLanguageTag();
  }

  /**
   * The request's language ({@code mateu.locale} when pinned) — English when it names none, never
   * the JVM's default locale.
   */
  private Locale resolveLocale(HttpRequest httpRequest) {
    if (httpRequest == null) return Locale.ENGLISH;
    var configured = ConfiguredLocale.tag();
    if (configured != null) return Locale.forLanguageTag(configured);
    String acceptLanguage = httpRequest.getHeaderValue("Accept-Language");
    if (acceptLanguage == null || acceptLanguage.isBlank()) return Locale.ENGLISH;
    try {
      String tag = acceptLanguage.split(",")[0].trim().split(";")[0].trim();
      return Locale.forLanguageTag(tag);
    } catch (Exception e) {
      return Locale.ENGLISH;
    }
  }

  /**
   * {@code text} in every language the server has: those of the translation files and of the {@code
   * messages} bundles.
   */
  public static Set<String> inEveryLanguage(String text) {
    var out = new LinkedHashSet<String>();
    out.add(text);
    TranslationRegistry declared = null;
    try {
      declared = MateuBeanProvider.getSingletonBean(TranslationRegistry.class);
    } catch (RuntimeException noBeans) {
      // no bean context: the files are read here, then
    }
    out.addAll((declared != null ? declared : FILES).inEveryLanguage(text));
    for (var said : List.copyOf(out)) {
      for (var bundle : Bundles.ALL) {
        if (bundle.containsKey(said)) {
          out.add(bundle.getString(said));
        }
      }
    }
    return out;
  }

  private static final TranslationRegistry FILES = new TranslationRegistry();

  /** The {@code messages} bundle of each language the application has it in, found once. */
  private static final class Bundles {
    private static final Collection<ResourceBundle> ALL = find();

    private static Collection<ResourceBundle> find() {
      var control =
          ResourceBundle.Control.getNoFallbackControl(ResourceBundle.Control.FORMAT_DEFAULT);
      var out = new LinkedHashMap<Locale, ResourceBundle>();
      for (var locale : Locale.getAvailableLocales()) {
        try {
          var bundle = ResourceBundle.getBundle("messages", locale, control);
          out.putIfAbsent(bundle.getLocale(), bundle);
        } catch (MissingResourceException none) {
          // the application has none in this language
        }
      }
      return List.copyOf(out.values());
    }
  }
}
