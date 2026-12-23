package io.mateu.core.infra.declarative.orchestrators.welcome;

import static io.mateu.core.domain.out.componentmapper.FieldMetadataExtractor.getLabel;
import static io.mateu.core.infra.reflection.read.AllFieldsProvider.getAllFields;

import io.mateu.core.infra.reflection.MetaAnnotations;
import io.mateu.uidl.annotations.Panel;
import io.mateu.uidl.data.Button;
import io.mateu.uidl.data.DashboardPanel;
import io.mateu.uidl.data.HeroSection;
import io.mateu.uidl.data.HorizontalAlignment;
import io.mateu.uidl.data.ResponsiveGrid;
import io.mateu.uidl.data.VerticalLayout;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.interfaces.HttpRequest;
import java.lang.reflect.Field;
import java.lang.reflect.Modifier;
import java.util.ArrayList;
import java.util.List;

/**
 * The {@link Welcome} composition, extracted so it works over ANY instance declaring the same field
 * conventions: {@link Button} fields become call-to-action buttons inside a centered hero,
 * {@code @Panel} component fields become highlight tiles on a grid below. Used by the {@link
 * Welcome} archetype (subclassing) and by page-level inference ({@code @AutoPage}) to render a
 * plain class as a landing page.
 */
public final class WelcomeComposer {

  public static Component compose(
      Object host, String id, String heroTitle, String heroSubtitle, String heroImage) {
    return compose(host, id, heroTitle, heroSubtitle, heroImage, null);
  }

  public static Component compose(
      Object host,
      String id,
      String heroTitle,
      String heroSubtitle,
      String heroImage,
      io.mateu.uidl.data.HeroTone heroTone) {
    return compose(host, id, heroTitle, heroSubtitle, heroImage, heroTone, null);
  }

  public static Component compose(
      Object host,
      String id,
      String heroTitle,
      String heroSubtitle,
      String heroImage,
      io.mateu.uidl.data.HeroTone heroTone,
      String heroOverline) {
    return compose(
        host, id, heroTitle, heroSubtitle, heroImage, heroTone, heroOverline, (HttpRequest) null);
  }

  /**
   * With only the tiles the caller may read; with no request, none that has an {@code @EyesOnly}.
   */
  public static Component compose(
      Object host,
      String id,
      String heroTitle,
      String heroSubtitle,
      String heroImage,
      io.mateu.uidl.data.HeroTone heroTone,
      String heroOverline,
      HttpRequest httpRequest) {
    List<Component> ctas = new ArrayList<>();
    List<Component> tiles = new ArrayList<>();
    for (Field field : getAllFields(host.getClass())) {
      if (Modifier.isStatic(field.getModifiers())) {
        continue;
      }
      if (!io.mateu.core.domain.FieldAccess.mayRead(host, field, httpRequest)) {
        continue; // drawn as a tile, it is still a field the caller may not read
      }
      field.setAccessible(true);
      Object value;
      try {
        value = field.get(host);
      } catch (IllegalAccessException e) {
        throw new RuntimeException(
            e); // field was just setAccessible(true) → effectively unreachable
      }
      if (value instanceof Button button) {
        ctas.add(button);
        continue;
      }
      if (!(value instanceof Component component)) {
        continue;
      }
      Panel panel = MetaAnnotations.find(field, Panel.class);
      if (panel != null) {
        tiles.add(
            DashboardPanel.builder()
                .id(field.getName())
                .title(!panel.title().isEmpty() ? translate(panel.title()) : getLabel(field))
                .subtitle(!panel.subtitle().isEmpty() ? translate(panel.subtitle()) : null)
                .colSpan(panel.colSpan())
                .rowSpan(panel.rowSpan())
                .content(component)
                .build());
      } else {
        tiles.add(component);
      }
    }
    List<Component> content = new ArrayList<>();
    content.add(
        HeroSection.builder()
            .id("hero")
            // in the app's language: an overridden heroTitle() ("${i18n.home.title}", or a key)
            // is the page's own text and goes through its translator like a @Title would
            .title(translate(heroTitle))
            .subtitle(translate(heroSubtitle))
            .image(heroImage)
            .tone(heroTone)
            .overline(translate(heroOverline))
            .centered(true)
            .content(ctas)
            .build());
    if (!tiles.isEmpty()) {
      // The highlight tiles land on the one responsive grid (coherence-plan #9), auto-fitting into
      // as many columns as fit — the same consolidation the Dashboard archetype uses, retiring the
      // bespoke DashboardLayout. The DashboardPanel tiles carry their own grid-column span.
      content.add(
          new ResponsiveGrid("highlights", List.of(), null, tiles, null, "align-items: stretch;"));
    }
    return VerticalLayout.builder()
        .id(id)
        .content(content)
        .fullWidth(true)
        .horizontalAlignment(HorizontalAlignment.STRETCH)
        .spacing(true)
        .build();
  }

  private WelcomeComposer() {}

  private static String translate(String text) {
    return io.mateu.core.domain.out.componentmapper.TranslatorContext.translate(text);
  }
}
