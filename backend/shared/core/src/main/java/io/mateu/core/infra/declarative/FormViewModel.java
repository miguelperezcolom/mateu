package io.mateu.core.infra.declarative;

import static io.mateu.core.domain.out.componentmapper.PageFormBuilder.getView;
import static io.mateu.uidl.Humanizer.toUpperCaseFirst;

import io.mateu.core.domain.out.componentmapper.DeclaredPageMetadata;
import io.mateu.core.infra.reflection.MetaAnnotations;
import io.mateu.uidl.annotations.Hidden;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.data.*;
import io.mateu.uidl.fluent.*;
import io.mateu.uidl.interfaces.*;
import java.util.*;
import java.util.Map;
import lombok.extern.slf4j.Slf4j;

@Slf4j
public class FormViewModel
    implements TriggersSupplier,
        ActionSupplier,
        ValidationSupplier,
        ComponentTreeSupplier,
        RuleSupplier {

  @Hidden String _state = "";
  @Hidden Map<String, Object> _show_detail = new HashMap<>();
  @Hidden Map<String, Object> _editing = new HashMap<>();

  @Override
  public List<Action> actions(HttpRequest httpRequest) {
    return List.of();
  }

  @Override
  public List<Trigger> triggers(HttpRequest httpRequest) {
    return List.of();
  }

  @Override
  public Component component(HttpRequest httpRequest) {
    return PageView.builder()
        .title(title())
        // .header(List.of(new Text("This in header")))
        .badges(createBadges(this, httpRequest))
        .kpis(createKpis(this))
        // .subtitle("This is a subtitle")
        .style(style())
        .toc(DeclaredPageMetadata.toc(this))
        .pageWidth(DeclaredPageMetadata.pageWidth(this))
        .content(
            getView(
                    this,
                    "base_url",
                    httpRequest.runActionRq().route(),
                    httpRequest.runActionRq().consumedRoute(),
                    httpRequest.runActionRq().initiatorComponentId(),
                    httpRequest,
                    false,
                    false)
                .stream()
                .toList())
        .toolbar(createToolbar(httpRequest))
        .buttons(createButtons(httpRequest))
        .build();
  }

  public static List<KPI> createKpis(Object instance) {
    return FormViewBadgesBuilder.createKpis(instance);
  }

  /** The chips of an object nested in a form: its {@code Status} fields. */
  public static List<Badge> createBadges(Object instance) {
    return FormViewBadgesBuilder.createBadges(instance);
  }

  /**
   * The header chips of a record's page, as any other page has them: {@code HeaderBadgesSupplier},
   * else {@code @BadgeInHeader} fields and {@code Status} fields.
   */
  public static List<Badge> createBadges(Object instance, HttpRequest httpRequest) {
    return FormViewBadgesBuilder.createBadges(instance, httpRequest);
  }

  @Override
  public List<Rule> rules() {
    return List.of();
  }

  @Override
  public List<Validation> validations() {
    return List.of();
  }

  public String title() {
    if (MetaAnnotations.isPresent(this.getClass(), Title.class)) {
      return io.mateu.core.domain.out.componentmapper.TranslatorContext.translate(
          MetaAnnotations.find(this.getClass(), Title.class).value());
    }
    return io.mateu.core.domain.out.componentmapper.TranslatorContext.translate(
        toUpperCaseFirst(getClass().getSimpleName()));
  }

  private List<UserTrigger> createToolbar(HttpRequest httpRequest) {
    return FormViewToolbarBuilder.createToolbar(this, httpRequest);
  }

  private List<UserTrigger> createButtons(HttpRequest httpRequest) {
    return FormViewToolbarBuilder.createButtons(this, httpRequest);
  }

  public Class<?> entityClass() {
    return getClass();
  }

  public static Map<String, Object> toMap(Object instance) {
    return FormViewSerializer.toMap(instance);
  }

  /**
   * Whether instances of {@code type} hold a dependency (an injected field, or a final one typed by
   * an interface or abstract class) that their state map leaves out — so the raw instance must
   * never be handed to the wire as state.
   */
  public static boolean holdsDependencies(Class<?> type) {
    return type != null && FormViewSerializer.holdsDependencies(type);
  }
}
