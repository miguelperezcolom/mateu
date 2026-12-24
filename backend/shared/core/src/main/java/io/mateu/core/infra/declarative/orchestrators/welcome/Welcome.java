package io.mateu.core.infra.declarative.orchestrators.welcome;

import io.mateu.uidl.annotations.Experimental;
import io.mateu.uidl.annotations.Panel;
import io.mateu.uidl.data.Button;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.interfaces.ComponentTreeSupplier;
import io.mateu.uidl.interfaces.HttpRequest;

/**
 * Welcome page: a friendly introduction to a flow — a big hero (title, subtitle, optional
 * background image) with call-to-action buttons, plus a grid of highlight tiles below.
 *
 * <ul>
 *   <li>{@link Button} fields become <b>call-to-action buttons</b> inside the hero. Their {@code
 *       actionId} runs the matching {@code @Action} method (return a {@code URI} to navigate).
 *   <li>Component fields annotated with {@link Panel} become <b>highlight tiles</b> on a responsive
 *       grid below.
 *   <li>Any other component field is placed on the grid as-is.
 * </ul>
 *
 * The hero's title and subtitle default to the page's {@code @Title} and {@code @Subtitle}.
 * Override {@link #heroOverline()}, {@link #heroTitle()}, {@link #heroSubtitle()} and {@link
 * #heroImage()} for the hero chrome.
 */
public abstract class Welcome implements ComponentTreeSupplier {

  /**
   * The hero's title. Defaults to the title the page declares ({@code @Title} / {@code
   * TitleSupplier}), null when it declares none.
   */
  protected String heroTitle() {
    return io.mateu.core.domain.out.componentmapper.ReflectionPageMapper.getDeclaredTitle(this);
  }

  /**
   * The hero's subtitle. Defaults to the subtitle the page declares ({@code @Subtitle} / {@code
   * SubtitleSupplier}), null when it declares none.
   */
  protected String heroSubtitle() {
    return io.mateu.core.domain.out.componentmapper.ReflectionPageMapper.getPageSubtitle(this);
  }

  /**
   * A short line above the hero title introducing it (the Redwood welcome page's overline: "Good
   * morning", "Sales"…). {@code null} (the default) for none.
   */
  @Experimental("hero overline (since 3.0)")
  protected String heroOverline() {
    return null;
  }

  /** Optional background image URL for the hero. */
  protected String heroImage() {
    return null;
  }

  /**
   * The hero band's tone (the Redwood welcome-page {@code backgroundColor}): {@link
   * io.mateu.uidl.data.HeroTone#auto} (the default) keeps the default look, any other hue paints a
   * dark tinted band with light ink.
   */
  @Experimental("hero tone (since 3.0)")
  protected io.mateu.uidl.data.HeroTone heroTone() {
    return io.mateu.uidl.data.HeroTone.auto;
  }

  @Override
  public String style() {
    return null;
  }

  @Override
  public Component component(HttpRequest httpRequest) {
    return WelcomeComposer.compose(
        this,
        id(),
        heroTitle(),
        heroSubtitle(),
        heroImage(),
        heroTone(),
        heroOverline(),
        httpRequest);
  }
}
