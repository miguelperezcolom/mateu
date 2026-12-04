package io.mateu.uidl.annotations;

import java.lang.annotation.Documented;
import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

/**
 * A text written in several languages: on a {@code Map<String, String>} field (language code →
 * text), drawn as ONE field with a language switch, a "show all" view and — while the application
 * registers a {@link io.mateu.uidl.interfaces.TextTranslator} — a Translate action and an "auto"
 * switch that fills the other languages from the one being written.
 *
 * <pre>{@code
 * @Multilingual(languages = {"es", "en", "de"})
 * @NotEmpty
 * Map<String, String> description = new LinkedHashMap<>();
 * }</pre>
 *
 * <p>The languages are {@link #languages()}, else the application's ({@link
 * io.mateu.uidl.interfaces.LanguagesSupplier} bean, else the {@code mateu.languages} setting —
 * {@code es,en,de}), else English only. The language shown first is the UI's when it is one of
 * them. {@code @NotEmpty}/{@code @NotNull} require the FIRST language. A listing column shows the
 * UI language (else the first one with a text).
 */
@Experimental("multilingual fields (since 3.1)")
@Retention(RetentionPolicy.RUNTIME)
@Target({ElementType.FIELD, ElementType.ANNOTATION_TYPE})
@Documented
public @interface Multilingual {

  /** The language codes ({@code es}, {@code en}, {@code pt-BR}…), the first one the main one. */
  String[] languages() default {};

  /** A text area per language instead of a one-line input. */
  boolean multiline() default false;

  /**
   * Whether the field offers machine translation while a {@link
   * io.mateu.uidl.interfaces.TextTranslator} is registered.
   */
  boolean translatable() default true;

  /**
   * Whether the "auto" switch starts ON: the other languages are filled from the one being written
   * (only those that are empty or were filled by the machine — a text a person wrote is never
   * overwritten).
   */
  boolean autoTranslate() default false;
}
