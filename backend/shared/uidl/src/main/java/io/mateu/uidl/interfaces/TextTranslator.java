package io.mateu.uidl.interfaces;

import io.mateu.uidl.annotations.Experimental;
import java.util.List;
import java.util.Map;

/**
 * The port that TRANSLATES the text of a {@link io.mateu.uidl.annotations.Multilingual} field.
 * Mateu ships the UI (the Translate action, the "auto" switch) but no translation service: the
 * application implements this over the one of its choice (DeepL, Google, an LLM, a glossary…) and
 * registers it as a bean. Without one, multilingual fields are typed by hand.
 *
 * <p>Not to be confused with {@link Translator}, which translates Mateu's own labels.
 */
@Experimental("multilingual fields (since 3.1)")
public interface TextTranslator {

  /**
   * The text in each target language (language code → text). A language it cannot translate is left
   * out; the field keeps what it had there.
   *
   * @param text what was written
   * @param from the language it was written in
   * @param to the languages wanted
   */
  Map<String, String> translate(String text, String from, List<String> to, HttpRequest httpRequest);
}
