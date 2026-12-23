package io.mateu.core.domain.out.componentmapper;

import static io.mateu.core.infra.reflection.read.AllFieldsProvider.getAllFields;
import static io.mateu.core.infra.reflection.read.AllMethodsProvider.getAllMethods;
import static io.mateu.uidl.Humanizer.toUpperCaseFirst;

import io.mateu.core.infra.reflection.MetaAnnotations;
import io.mateu.uidl.annotations.*;
import io.mateu.uidl.data.Badge;
import io.mateu.uidl.data.BannerTheme;
import io.mateu.uidl.data.KPI;
import io.mateu.uidl.data.PageBanner;
import io.mateu.uidl.data.PeerNav;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.interfaces.*;
import java.util.List;

final class PageMetadataExtractor {

  static String getPageTitle(Object instance) {
    if (instance instanceof PageTitleSupplier pageTitleSupplier) {
      return TranslatorContext.translate(pageTitleSupplier.pageTitle());
    }
    if (MetaAnnotations.isPresent(instance.getClass(), PageTitle.class)) {
      return TranslatorContext.translate(
          MetaAnnotations.find(instance.getClass(), PageTitle.class).value());
    }
    return TranslatorContext.translate(toUpperCaseFirst(instance.getClass().getSimpleName()));
  }

  static String getTitle(Object instance) {
    return getTitle(instance, null);
  }

  /** The title for a caller: a record's own name is a field, and they may not read every one. */
  static String getTitle(Object instance, HttpRequest httpRequest) {
    if (instance instanceof TitleSupplier titleSupplier) {
      return TranslatorContext.translate(titleSupplier.title());
    }
    if (MetaAnnotations.isPresent(instance.getClass(), Title.class)) {
      return TranslatorContext.translate(
          MetaAnnotations.find(instance.getClass(), Title.class).value());
    }
    if (instance instanceof Named && !mayReadName(instance, httpRequest)) {
      return getPageTitle(instance);
    }
    if (instance instanceof Named named) {
      // a Named entity's name() is a record FIELD: data, so neither a template nor markup — it
      // travels marked titleIsText (titledByData) and escaped like any other data title
      return io.mateu.uidl.Templates.literal(TranslatorContext.translate(named.name()));
    }
    if (instance != null) {
      // A UI component's toString is never a page title. The rule below reads an overridden
      // toString as the developer naming the record ("Booking 123"), which holds for a domain
      // object and never for a component: every uidl component is a record, so its generated
      // toString is a field dump — that is how a page once came back titled
      // "Data[data={error=Process not found}, style=, cssClasses=, newState=null]", in the header
      // AND in the browser tab.
      if (instance instanceof Component) {
        return getPageTitle(instance);
      }
      try {
        if (instance.getClass().getMethod("toString").getDeclaringClass().equals(Object.class)) {
          return getPageTitle(instance);
        }
      } catch (NoSuchMethodException ignored) {
      }
      // A record's GENERATED toString is a field dump too ("Note[id=null, text=]"), and records
      // are what a capability listing's rows, details and forms usually are — the detail and the
      // New drawer were titled with it. Only a toString the record declares itself names it.
      if (isGeneratedToString(instance)) {
        return getPageTitle(instance);
      }
      // toString() is DATA (a record's values), not a template: it must not be evaluated — and
      // not markup either: the page header renders it as text (titledByData, DataTitles)
      return io.mateu.uidl.Templates.literal(TranslatorContext.translate(instance.toString()));
    }
    return null;
  }

  /**
   * Whether {@link #getTitle} titles {@code instance} with DATA — a {@code Named} entity's {@code
   * name()} or its own {@code toString()} — rather than a string the developer declared ({@code
   * TitleSupplier}, {@code @Title}) or the class name.
   */
  static boolean titledByData(Object instance, HttpRequest httpRequest) {
    if (instance == null
        || instance instanceof TitleSupplier
        || MetaAnnotations.isPresent(instance.getClass(), Title.class)
        || instance instanceof Component) {
      return false;
    }
    if (instance instanceof Named named) {
      return mayReadName(instance, httpRequest) && named.name() != null && !named.name().isBlank();
    }
    try {
      if (instance.getClass().getMethod("toString").getDeclaringClass().equals(Object.class)) {
        return false;
      }
    } catch (NoSuchMethodException ignored) {
      return false;
    }
    return !isGeneratedToString(instance);
  }

  private static boolean mayReadName(Object named, HttpRequest httpRequest) {
    return io.mateu.core.infra.reflection.read.AllFieldsProvider.getAllFields(named.getClass())
        .stream()
        .filter(field -> "name".equals(field.getName()))
        .allMatch(field -> io.mateu.core.domain.FieldAccess.mayRead(named, field, httpRequest));
  }

  /**
   * Whether an object's toString is a field dump nobody wrote: a record's, or Lombok's {@code
   * Name(a=1, b=2)} ({@code @Data}, {@code @Value}, {@code @ToString}) — which names nothing, and
   * says every field, the ones the caller may not read too.
   */
  private static boolean isGeneratedToString(Object instance) {
    var type = instance.getClass();
    if (type.isRecord()) {
      return isGeneratedRecordToString(instance);
    }
    var text = instance.toString();
    if (text == null) {
      return false;
    }
    for (Class<?> c = type; c != null && c != Object.class; c = c.getSuperclass()) {
      // Lombok names a nested class with its outer ones: Outer.Inner(...)
      var start = text.indexOf(c.getSimpleName() + "(");
      if (start < 0
          || !text.endsWith(")")
          || !(start == 0 || text.charAt(start - 1) == '.')
          || !text.substring(0, start).chars().allMatch(ch -> ch == '.' || isNamePart(ch))) {
        continue;
      }
      var inside = text.substring(start + c.getSimpleName().length() + 1);
      if (inside.startsWith("super=")
          || java.util.Arrays.stream(c.getDeclaredFields())
              .anyMatch(field -> inside.startsWith(field.getName() + "="))) {
        return true;
      }
    }
    return false;
  }

  private static boolean isNamePart(int ch) {
    return Character.isJavaIdentifierPart(ch);
  }

  /** Whether a record's toString is the one the compiler generates: {@code Name[a=1, b=2]}. */
  private static boolean isGeneratedRecordToString(Object record) {
    var text = String.valueOf(record);
    var prefix = record.getClass().getSimpleName() + "[";
    if (!text.startsWith(prefix) || !text.endsWith("]")) {
      return false;
    }
    var components = io.mateu.core.domain.Records.components(record.getClass());
    if (components == null || components.length == 0) {
      return text.equals(prefix + "]");
    }
    return text.startsWith(prefix + components[0].getName() + "=");
  }

  static String getSubtitle(Object instance) {
    if (instance instanceof SubtitleSupplier subtitleSupplier) {
      return TranslatorContext.translate(subtitleSupplier.subtitle());
    }
    if (MetaAnnotations.isPresent(instance.getClass(), Subtitle.class)) {
      return TranslatorContext.translate(
          MetaAnnotations.find(instance.getClass(), Subtitle.class).value());
    }
    return null;
  }

  /**
   * The line of text shown above the page title (Redwood's {@code overlineText}), from {@link
   * OverlineSupplier} or the {@code @Overline} annotation — supplier first, so a runtime value wins
   * over a declared one. {@code null} when the page declares neither.
   */
  static String getOverline(Object instance) {
    if (instance instanceof OverlineSupplier overlineSupplier) {
      return TranslatorContext.translate(overlineSupplier.overline());
    }
    if (MetaAnnotations.isPresent(instance.getClass(), Overline.class)) {
      return TranslatorContext.translate(
          MetaAnnotations.find(instance.getClass(), Overline.class).value());
    }
    return null;
  }

  /**
   * What the header shows while the title is still empty (Redwood's {@code pageTitlePlaceholder}),
   * from {@link TitlePlaceholderSupplier} or the {@code @TitlePlaceholder} annotation — supplier
   * first. {@code null} when the page declares neither.
   */
  static String getTitlePlaceholder(Object instance) {
    if (instance instanceof TitlePlaceholderSupplier titlePlaceholderSupplier) {
      return TranslatorContext.translate(titlePlaceholderSupplier.titlePlaceholder());
    }
    if (MetaAnnotations.isPresent(instance.getClass(), TitlePlaceholder.class)) {
      return TranslatorContext.translate(
          MetaAnnotations.find(instance.getClass(), TitlePlaceholder.class).value());
    }
    return null;
  }

  static String getFavicon(Object instance) {
    if (MetaAnnotations.isPresent(instance.getClass(), FavIcon.class)) {
      return MetaAnnotations.find(instance.getClass(), FavIcon.class).value();
    }
    return null;
  }

  static String getCssClasses(Object instance) {
    if (MetaAnnotations.isPresent(instance.getClass(), CssClasses.class)) {
      return MetaAnnotations.find(instance.getClass(), CssClasses.class).value();
    }
    return null;
  }

  static String getStyle(Object instance) {
    var style =
        MetaAnnotations.isPresent(instance.getClass(), Style.class)
            ? MetaAnnotations.find(instance.getClass(), Style.class).value()
            : "";
    if (MetaAnnotations.isPresent(instance.getClass(), io.mateu.uidl.annotations.Compact.class)) {
      style = style + ";" + io.mateu.uidl.StyleConstants.COMPACT;
    }
    return style.isBlank() ? null : style;
  }

  /**
   * Tri-state flag for the sticky sections index (see {@link Toc}): {@code null} when the
   * annotation is absent (frontend auto-heuristic), otherwise the annotation's {@code value()}.
   */
  static Boolean getToc(Object instance) {
    var c = instance instanceof Class ? (Class) instance : instance.getClass();
    return MetaAnnotations.isPresent(c, Toc.class)
        ? MetaAnnotations.find(c, Toc.class).value()
        : null;
  }

  /**
   * Tri-state page width (see {@link PageWidth}): {@code null} when neither the annotation nor the
   * {@link PageWidthSupplier} hook says anything (the renderer infers it from the content,
   * defaulting to {@code FIXED}). The annotation on the concrete view class wins over the hook, so
   * a view can override the width its archetype declares.
   */
  static PageWidthStyle getPageWidth(Object instance) {
    var c = instance instanceof Class ? (Class) instance : instance.getClass();
    var annotation = MetaAnnotations.find(c, PageWidth.class);
    if (annotation != null) {
      return annotation.value();
    }
    if (instance instanceof PageWidthSupplier pageWidthSupplier) {
      return pageWidthSupplier.pageWidth();
    }
    return null;
  }

  /**
   * The badges a page supplies in code, or null when it supplies none: {@link
   * HeaderBadgesSupplier}.
   */
  private static List<Badge> suppliedHeaderBadges(Object instance) {
    if (instance instanceof HeaderBadgesSupplier supplier) {
      var badges = supplier.headerBadges();
      return badges != null ? badges : List.of();
    }
    return null;
  }

  static List<Badge> getBadges(Object instance, HttpRequest httpRequest) {
    List<Badge> supplied = suppliedHeaderBadges(instance);
    if (supplied != null) {
      return supplied.stream()
          .filter(b -> b != null && b.text() != null && !b.text().isBlank())
          .toList();
    }
    // Fields annotated with @BadgeInHeader generate reactive expression-based badges so they
    // update when state changes without needing a full component re-render.
    var badges = new java.util.ArrayList<Badge>(annotatedHeaderBadges(instance, httpRequest));
    // A Status-typed field is never a form field (FormFieldFilter drops it): it is the page's
    // status chip, exactly as on the declarative views (FormViewModel). Before, a plain page
    // dropped it from the body and showed it nowhere. A null Status = no chip.
    getAllFields(instance.getClass()).stream()
        .filter(field -> io.mateu.uidl.data.Status.class.equals(field.getType()))
        .filter(field -> !MetaAnnotations.isPresent(field, io.mateu.uidl.annotations.Hidden.class))
        .filter(field -> io.mateu.core.domain.FieldAccess.mayRead(instance, field, httpRequest))
        .filter(
            field ->
                io.mateu.core.infra.reflection.read.ValueProvider.getValue(field, instance) != null)
        .map(
            field ->
                Badge.builder()
                    .text("${state." + field.getName() + ".message}")
                    .color("${state." + field.getName() + ".type}")
                    .build())
        .forEach(badges::add);
    return badges;
  }

  private static List<Badge> annotatedHeaderBadges(Object instance, HttpRequest httpRequest) {
    return getAllFields(instance.getClass()).stream()
        .filter(
            field ->
                MetaAnnotations.isPresent(field, io.mateu.uidl.annotations.BadgeInHeader.class))
        // bound to the state, which leaves out what the caller may not read: no badge either
        .filter(field -> io.mateu.core.domain.FieldAccess.mayRead(instance, field, httpRequest))
        .map(
            field -> {
              var ann = MetaAnnotations.find(field, io.mateu.uidl.annotations.BadgeInHeader.class);
              String label =
                  ann.label().isBlank() ? FieldMetadataExtractor.getLabel(field) : ann.label();
              String text;
              if (boolean.class.equals(field.getType()) || Boolean.class.equals(field.getType())) {
                // Show badge only when the field is true
                text = "${state." + field.getName() + " ? '" + label + "' : ''}";
              } else {
                // Use the field value directly as badge text (empty/null = hidden)
                text = "${state." + field.getName() + "}";
              }
              return Badge.builder()
                  .text(text)
                  .color(ann.color())
                  .primary(ann.primary())
                  .small(ann.small())
                  .pill(ann.pill())
                  .build();
            })
        .toList();
  }

  static List<KPI> getKpis(Object instance) {
    return getKpis(instance, null);
  }

  /**
   * The page's KPIs for THIS caller. A KPI's text is the field's value, read here and sent in the
   * page's metadata — not through the state, which leaves out what the caller may not read: the KPI
   * of an {@code @EyesOnly} field was sent to everybody.
   */
  static List<KPI> getKpis(Object instance, HttpRequest httpRequest) {
    return getAllFields(instance.getClass()).stream()
        .filter(field -> MetaAnnotations.isPresent(field, io.mateu.uidl.annotations.KPI.class))
        .filter(field -> io.mateu.core.domain.FieldAccess.mayRead(instance, field, httpRequest))
        .map(
            field -> {
              field.setAccessible(true);
              String text;
              String locale = null;
              try {
                Object value = field.get(instance);
                locale = KeyFigures.localeOf(value);
                // the value is data, shown as is (never evaluated as a template)
                text = io.mateu.uidl.Templates.literal(KeyFigures.textOf(value));
              } catch (Exception e) {
                text = "${state." + field.getName() + "}";
              }
              return KPI.builder()
                  .title(FieldMetadataExtractor.getLabel(field))
                  .text(text)
                  .tone(Tones.of(instance, field.getName()))
                  .dataType(KeyFigures.typeOf(field))
                  .locale(locale)
                  .build();
            })
        .toList();
  }

  static List<PageBanner> getBanners(Object instance, HttpRequest httpRequest) {
    if (instance instanceof BannerSupplier bannerSupplier) {
      return bannerSupplier.banners();
    }
    return getAllMethods(instance.getClass()).stream()
        .filter(method -> MetaAnnotations.isPresent(method, Banner.class))
        .filter(method -> io.mateu.core.domain.Authorizer.isVisible(method, httpRequest))
        .map(
            method -> {
              var ann = MetaAnnotations.find(method, Banner.class);
              String description = null;
              if (method.getReturnType() == String.class) {
                try {
                  method.setAccessible(true);
                  description = (String) method.invoke(instance);
                } catch (Exception ignored) {
                }
              }
              String title =
                  ann.title().isEmpty() ? FieldMetadataExtractor.getLabel(method) : ann.title();
              BannerTheme theme = ann.theme() != null ? ann.theme() : BannerTheme.INFO;
              return new PageBanner(
                  theme, title, description, ann.closeable(), ann.timeoutSeconds());
            })
        .toList();
  }

  /**
   * Lateral peer navigation (previous/next object arrows in the header) from a {@link
   * PeerNavigationSupplier}. {@code null} when the page supplies none.
   */
  static PeerNav getPeerNav(Object instance, HttpRequest httpRequest) {
    if (instance instanceof PeerNavigationSupplier supplier) {
      return supplier.peers(httpRequest);
    }
    return null;
  }

  /**
   * The header's record/context switcher, from a page implementing {@link
   * io.mateu.uidl.interfaces.RecordSwitcherSupplier}. {@code null} when the page supplies none.
   */
  static io.mateu.uidl.data.RecordSwitcher getSwitcher(Object instance, HttpRequest httpRequest) {
    if (instance instanceof io.mateu.uidl.interfaces.RecordSwitcherSupplier supplier) {
      return supplier.switcher(httpRequest);
    }
    return null;
  }

  /**
   * The page's "last updated" timestamp from the first {@code @Timestamp} field, as text (an
   * optional label prefix + the value's {@code toString()}). {@code null} when there is no such
   * field or its value is null.
   */
  static String getTimestamp(Object instance) {
    return getTimestamp(instance, null);
  }

  /** The page's timestamp for THIS caller: a field they may not read gives none (as a KPI). */
  static String getTimestamp(Object instance, HttpRequest httpRequest) {
    for (var field : getAllFields(instance.getClass())) {
      if (!MetaAnnotations.isPresent(field, Timestamp.class)) {
        continue;
      }
      if (!io.mateu.core.domain.FieldAccess.mayRead(instance, field, httpRequest)) {
        return null;
      }
      field.setAccessible(true);
      Object value;
      try {
        value = field.get(instance);
      } catch (IllegalAccessException e) {
        throw new RuntimeException(
            e); // field was just setAccessible(true) → effectively unreachable
      }
      if (value == null) {
        return null;
      }
      String prefix = MetaAnnotations.find(field, Timestamp.class).value();
      var text = io.mateu.uidl.Templates.literal(value.toString()); // data, not a template
      return prefix.isBlank() ? text : prefix + " " + text;
    }
    return null;
  }
}
