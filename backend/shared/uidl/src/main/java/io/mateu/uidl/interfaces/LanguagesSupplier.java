package io.mateu.uidl.interfaces;

import io.mateu.uidl.annotations.Experimental;
import java.util.List;

/**
 * The languages of the application's {@link io.mateu.uidl.annotations.Multilingual} fields that do
 * not declare their own — a bean, asked per request (a tenant may write in other languages). The
 * first one is the main one. Wins over the {@code mateu.languages} setting.
 */
@Experimental("multilingual fields (since 3.1)")
public interface LanguagesSupplier {

  /** The language codes; null or empty = no opinion (the setting decides). */
  List<String> languages(HttpRequest httpRequest);
}
