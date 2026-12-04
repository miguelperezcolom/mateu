package io.mateu.core.infra.multilingual;

import io.mateu.uidl.di.MateuBeanProvider;
import io.mateu.uidl.interfaces.TextTranslator;
import java.util.Collection;
import java.util.List;
import java.util.Optional;

/** The {@link TextTranslator} the application registered, if any. */
public final class TextTranslators {

  private TextTranslators() {}

  /** The translators registered; empty before Mateu has booted. */
  public static Collection<TextTranslator> registered() {
    try {
      if (!MateuBeanProvider.isInitialized()) {
        return List.of();
      }
      return MateuBeanProvider.getSingletonBeans(TextTranslator.class);
    } catch (RuntimeException notInitialised) {
      return List.of();
    }
  }

  /** The one that translates (the first one registered). */
  public static Optional<TextTranslator> first() {
    return registered().stream().findFirst();
  }
}
