package io.mateu.core.domain.out.componentmapper;

import static io.mateu.core.domain.out.componentmapper.FieldMetadataExtractor.getLabel;
import static io.mateu.core.infra.reflection.read.AllFieldsProvider.getAllFields;
import static io.mateu.core.infra.reflection.read.AllMethodsProvider.getAllMethods;
import static io.mateu.uidl.Humanizer.toUpperCaseFirst;

import io.mateu.core.domain.AudienceGate;
import io.mateu.core.domain.Authorizer;
import io.mateu.core.infra.reflection.MetaAnnotations;
import io.mateu.uidl.annotations.Audience;
import io.mateu.uidl.annotations.DisabledUnless;
import io.mateu.uidl.annotations.Fab;
import io.mateu.uidl.annotations.Hidden;
import io.mateu.uidl.annotations.Label;
import io.mateu.uidl.annotations.Toolbar;
import io.mateu.uidl.data.Button;
import io.mateu.uidl.data.ButtonColor;
import io.mateu.uidl.data.ButtonGroup;
import io.mateu.uidl.data.ButtonSize;
import io.mateu.uidl.data.ButtonStyle;
import io.mateu.uidl.fluent.UserTrigger;
import io.mateu.uidl.interfaces.ButtonsSupplier;
import io.mateu.uidl.interfaces.DisabledSupplier;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.ToolbarSupplier;
import io.mateu.uidl.interfaces.VisibilitySupplier;
import java.lang.annotation.Annotation;
import java.lang.reflect.AnnotatedElement;
import java.lang.reflect.Field;
import java.lang.reflect.Member;
import java.lang.reflect.Method;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.stream.Stream;

final class PageButtonsBuilder {

  private record RawButton(
      String label,
      String actionId,
      boolean disabled,
      ButtonStyle buttonStyle,
      ButtonColor buttonColor,
      ButtonSize buttonSize,
      String group,
      boolean groupPrimary,
      boolean separatorBefore,
      int order,
      Enablement enablement,
      String shortcut) {
    RawButton(
        String label,
        String actionId,
        boolean disabled,
        ButtonStyle buttonStyle,
        ButtonColor buttonColor,
        ButtonSize buttonSize,
        String group,
        boolean groupPrimary,
        boolean separatorBefore,
        int order,
        Enablement enablement) {
      this(
          label,
          actionId,
          disabled,
          buttonStyle,
          buttonColor,
          buttonSize,
          group,
          groupPrimary,
          separatorBefore,
          order,
          enablement,
          null);
    }

    /** Under another id; the key of its action goes on it, or nothing names that id in words. */
    RawButton as(String id, String shortcut) {
      return new RawButton(
          label,
          id,
          disabled,
          buttonStyle,
          buttonColor,
          buttonSize,
          group,
          groupPrimary,
          separatorBefore,
          order,
          enablement,
          shortcut);
    }
  }

  /** What hierarchical actions add to an annotated button (selection already compiled). */
  private record Enablement(
      String section,
      String enabledWhen,
      String visibleWhen,
      String disabledReason,
      String confirm,
      boolean rowsSelectedRequired) {
    static final Enablement NONE = new Enablement(null, null, null, null, null, false);

    static Enablement from(AnnotatedElement element, HttpRequest httpRequest) {
      var d = io.mateu.core.domain.ActionEnablement.declared(element);
      if (d.isNone()) {
        return NONE;
      }
      var compiled =
          io.mateu.core.domain.ActionEnablement.compile(
              element, d.selection(), d.enabledWhen(), d.disabledReason(), httpRequest);
      return new Enablement(
          d.section(),
          compiled.enabledWhen(),
          d.visibleWhen(),
          compiled.disabledReason() == null
              ? null
              : TranslatorContext.translate(compiled.disabledReason()),
          d.confirm() == null ? null : TranslatorContext.translate(d.confirm()),
          compiled.rowsSelectedRequired());
    }
  }

  private static String blankToNull(String value) {
    return value == null || value.isBlank() ? null : value;
  }

  static Collection<? extends UserTrigger> getButtons(Object instance, HttpRequest httpRequest) {
    if (instance instanceof ButtonsSupplier buttonsSupplier) {
      return buttonsSupplier.buttons();
    }
    return collect(instance, httpRequest, io.mateu.uidl.annotations.Button.class);
  }

  static Collection<? extends UserTrigger> getToolbar(Object instance, HttpRequest httpRequest) {
    if (instance instanceof ToolbarSupplier toolbarSupplier) {
      return toolbarSupplier.toolbar();
    }
    return collect(instance, httpRequest, Toolbar.class);
  }

  /**
   * Collects the buttons declared by the {@code marker} annotation ({@code @Button} or
   * {@code @Toolbar}) on the instance's visible fields and methods, then groups them. {@code
   * getButtons} and {@code getToolbar} differ only in this marker (and the supplier short-circuit
   * above).
   */
  private static Collection<? extends UserTrigger> collect(
      Object instance, HttpRequest httpRequest, Class<? extends Annotation> marker) {
    var rawButtons =
        Stream.concat(
                annotatedFields(instance, httpRequest, marker),
                annotatedMethods(instance, httpRequest, marker))
            .toList();
    return groupRawButtons(rawButtons);
  }

  /** A record's toolbar on a crud's page ({@link RecordToolbar}): methods, under other ids. */
  static List<UserTrigger> toolbarOf(List<RecordToolbar.Source> sources, HttpRequest httpRequest) {
    var rawButtons = new ArrayList<RawButton>();
    for (var source : sources) {
      if (source.instance() == null) {
        continue;
      }
      getAllMethods(source.instance().getClass()).stream()
          .filter(method -> MetaAnnotations.isPresent(method, source.marker()))
          .filter(source.which())
          .filter(method -> isVisible(source.instance(), method, httpRequest))
          .map(
              method ->
                  getRawButtonFromMethod(
                          method,
                          Toolbar.class,
                          isDisabled(source.instance(), method, httpRequest),
                          httpRequest)
                      .as(
                          source.actionId().apply(method),
                          io.mateu.uidl.fluent.ToolbarButtons.shortcutOf(
                              MetaAnnotations.find(
                                  method, io.mateu.uidl.annotations.Action.class))))
          .forEach(rawButtons::add);
    }
    return new ArrayList<>(groupRawButtons(rawButtons));
  }

  private static Stream<RawButton> annotatedFields(
      Object instance, HttpRequest httpRequest, Class<? extends Annotation> marker) {
    return getAllFields(instance.getClass()).stream()
        .filter(field -> MetaAnnotations.isPresent(field, marker))
        .filter(field -> isVisible(instance, field, httpRequest))
        .map(
            field ->
                getRawButtonFromField(
                    field, isDisabled(instance, field, httpRequest), httpRequest));
  }

  private static Stream<RawButton> annotatedMethods(
      Object instance, HttpRequest httpRequest, Class<? extends Annotation> marker) {
    return getAllMethods(instance.getClass()).stream()
        .filter(method -> MetaAnnotations.isPresent(method, marker))
        // a bulk-bar button (@Button(forGrid)) is drawn above its grid, not with the page's
        .filter(
            method -> marker != io.mateu.uidl.annotations.Button.class || forGrid(method) == null)
        .filter(method -> isVisible(instance, method, httpRequest))
        .map(
            method ->
                getRawButtonFromMethod(
                    method, marker, isDisabled(instance, method, httpRequest), httpRequest));
  }

  /**
   * A field/method contributes a button unless it is {@code @Hidden}, hidden by a supplier, or
   * projected out by an unmatched {@code @Audience}, or restricted by an {@code @EyesOnly} the
   * caller does not satisfy (refused on invocation; not even advertised).
   */
  private static boolean isVisible(Object instance, Member member, HttpRequest httpRequest) {
    var element = (AnnotatedElement) member;
    boolean notHidden =
        !MetaAnnotations.isPresent(element, Hidden.class)
            || !MetaAnnotations.find(element, Hidden.class).value().isEmpty();
    boolean notHiddenBySupplier =
        !(instance instanceof VisibilitySupplier vs) || !vs.isHidden(member.getName(), httpRequest);
    boolean forCurrentAudience =
        AudienceGate.visible(MetaAnnotations.find(element, Audience.class), httpRequest);
    return notHidden
        && notHiddenBySupplier
        && forCurrentAudience
        && Authorizer.isVisible(element, httpRequest);
  }

  /**
   * Disabled by a {@link DisabledSupplier} on the instance or an unsatisfied {@link
   * DisabledUnless}.
   */
  private static boolean isDisabled(Object instance, Member member, HttpRequest httpRequest) {
    return (instance instanceof DisabledSupplier ds && ds.isDisabled(member.getName(), httpRequest))
        || disabledByPermission((AnnotatedElement) member, httpRequest);
  }

  /** Disabled when a {@link DisabledUnless} on the button field/method is not satisfied. */
  private static boolean disabledByPermission(AnnotatedElement element, HttpRequest httpRequest) {
    return MetaAnnotations.isPresent(element, DisabledUnless.class)
        && !Authorizer.isAuthorized(
            MetaAnnotations.find(element, DisabledUnless.class), httpRequest);
  }

  private static Collection<? extends UserTrigger> groupRawButtons(List<RawButton> rawButtons) {
    var sorted = rawButtons.stream().sorted(Comparator.comparingInt(RawButton::order)).toList();
    var grouped = new LinkedHashMap<String, List<RawButton>>();
    for (var raw : sorted) {
      String top = topSegment(raw.group());
      String key = top.isEmpty() ? "__solo__" + raw.actionId() : top;
      grouped.computeIfAbsent(key, k -> new ArrayList<>()).add(raw);
    }

    List<UserTrigger> result = new ArrayList<>();
    for (var entry : grouped.entrySet()) {
      List<RawButton> group = entry.getValue();
      if (group.size() == 1 && topSegment(group.get(0).group()).isEmpty()) {
        var r = group.get(0);
        result.add(buttonOf(r).toBuilder().separatorBefore(r.separatorBefore()).build());
      } else {
        var first = group.get(0);
        var top = topSegment(first.group());
        // a member of the group itself (not of a submenu) marked groupPrimary makes the group a
        // SPLIT button: it runs from the button, the others go behind the ▾
        var primary =
            group.stream()
                .filter(r -> r.groupPrimary() && rest(r.group()).isEmpty())
                .findFirst()
                .orElse(null);
        var members = group.stream().filter(r -> r != primary).toList();
        var label = toUpperCaseFirst(top);
        if (members.stream().allMatch(r -> rest(r.group()).isEmpty())) {
          // one level, the shape before hierarchical actions
          result.add(
              ButtonGroup.builder()
                  .id(top)
                  .label(label)
                  .separatorBefore(first.separatorBefore())
                  .primary(primary == null ? null : buttonOf(primary))
                  .buttons(members.stream().map(PageButtonsBuilder::buttonOf).toList())
                  .build());
        } else {
          result.add(
              ButtonGroup.builder()
                  .id(top)
                  .label(label)
                  .separatorBefore(first.separatorBefore())
                  .primary(primary == null ? null : buttonOf(primary))
                  .buttons(List.of())
                  .items(itemsOf(members, 1))
                  .build());
        }
      }
    }
    return result;
  }

  /**
   * A menu's entries from buttons whose group paths ("Documents/Print/…") reach at least {@code
   * depth} segments: those ending at this depth are buttons, the others nest in a submenu named by
   * their next segment, placed where its first member stands.
   */
  private static List<UserTrigger> itemsOf(List<RawButton> members, int depth) {
    var bySubmenu = new LinkedHashMap<String, List<RawButton>>();
    for (var r : members) {
      var segments = segments(r.group());
      String key = segments.size() <= depth ? "__solo__" + r.actionId() : segments.get(depth);
      bySubmenu.computeIfAbsent(key, k -> new ArrayList<>()).add(r);
    }
    var items = new ArrayList<UserTrigger>();
    for (var entry : bySubmenu.entrySet()) {
      var list = entry.getValue();
      if (entry.getKey().startsWith("__solo__")) {
        var r = list.get(0);
        items.add(buttonOf(r).toBuilder().separatorBefore(r.separatorBefore()).build());
      } else {
        var name = entry.getKey();
        items.add(
            ButtonGroup.builder()
                .id(name)
                .label(toUpperCaseFirst(name))
                .separatorBefore(list.get(0).separatorBefore())
                .buttons(List.of())
                .items(itemsOf(list, depth + 1))
                .build());
      }
    }
    return items;
  }

  private static List<String> segments(String group) {
    if (group == null || group.isBlank()) {
      return List.of();
    }
    return java.util.Arrays.stream(group.split("/"))
        .map(String::trim)
        .filter(segment -> !segment.isEmpty())
        .toList();
  }

  private static String topSegment(String group) {
    var segments = segments(group);
    return segments.isEmpty() ? "" : segments.get(0);
  }

  private static List<String> rest(String group) {
    var segments = segments(group);
    return segments.isEmpty() ? List.of() : segments.subList(1, segments.size());
  }

  private static Button buttonOf(RawButton r) {
    var e = r.enablement() == null ? Enablement.NONE : r.enablement();
    return Button.builder()
        .label(r.label())
        .actionId(r.actionId())
        .disabled(r.disabled())
        .buttonStyle(r.buttonStyle())
        .color(r.buttonColor())
        .size(r.buttonSize())
        .section(e.section())
        .enabledWhen(e.enabledWhen())
        .visibleWhen(e.visibleWhen())
        .disabledReason(e.disabledReason())
        .confirm(e.confirm())
        .rowsSelectedRequired(e.rowsSelectedRequired())
        .shortcut(r.shortcut())
        .build();
  }

  private static RawButton getRawButtonFromMethod(
      Method method, Class<?> annotationClass, boolean disabled, HttpRequest httpRequest) {
    Enablement enablement = Enablement.NONE;
    String group = "";
    boolean groupPrimary = false;
    boolean separatorBefore = false;
    int order = 0;
    ButtonStyle buttonStyle = null;
    ButtonColor buttonColor = null;
    ButtonSize buttonSize = null;

    if (annotationClass == Toolbar.class) {
      var ann = MetaAnnotations.find(method, Toolbar.class);
      if (ann != null) {
        buttonStyle = ann.buttonStyle() != ButtonStyle.none ? ann.buttonStyle() : null;
        buttonColor = ann.buttonColor() != ButtonColor.none ? ann.buttonColor() : null;
        buttonSize = ann.buttonSize() != ButtonSize.none ? ann.buttonSize() : null;
        group = ann.group();
        groupPrimary = ann.groupPrimary();
        separatorBefore = ann.separatorBefore();
        order = ann.order();
        enablement = Enablement.from(method, httpRequest);
      }
    } else {
      var ann = MetaAnnotations.find(method, io.mateu.uidl.annotations.Button.class);
      if (ann != null) {
        buttonStyle = ann.buttonStyle() != ButtonStyle.none ? ann.buttonStyle() : null;
        buttonColor = ann.buttonColor() != ButtonColor.none ? ann.buttonColor() : null;
        buttonSize = ann.buttonSize() != ButtonSize.none ? ann.buttonSize() : null;
        group = ann.group();
        groupPrimary = ann.groupPrimary();
        separatorBefore = ann.separatorBefore();
        order = ann.order();
        enablement = Enablement.from(method, httpRequest);
      }
    }

    return new RawButton(
        getLabelForMethod(method),
        method.getName(),
        disabled,
        buttonStyle,
        buttonColor,
        buttonSize,
        group,
        groupPrimary,
        separatorBefore,
        order,
        enablement);
  }

  private static RawButton getRawButtonFromField(
      Field field, boolean disabled, HttpRequest httpRequest) {
    Enablement enablement = Enablement.NONE;
    String group = "";
    boolean groupPrimary = false;
    boolean separatorBefore = false;
    int order = 0;
    ButtonStyle buttonStyle = null;
    ButtonColor buttonColor = null;
    ButtonSize buttonSize = null;

    var toolbarAnn = MetaAnnotations.find(field, Toolbar.class);
    var buttonAnn = MetaAnnotations.find(field, io.mateu.uidl.annotations.Button.class);

    if (toolbarAnn != null) {
      buttonStyle = toolbarAnn.buttonStyle() != ButtonStyle.none ? toolbarAnn.buttonStyle() : null;
      buttonColor = toolbarAnn.buttonColor() != ButtonColor.none ? toolbarAnn.buttonColor() : null;
      buttonSize = toolbarAnn.buttonSize() != ButtonSize.none ? toolbarAnn.buttonSize() : null;
      group = toolbarAnn.group();
      groupPrimary = toolbarAnn.groupPrimary();
      separatorBefore = toolbarAnn.separatorBefore();
      order = toolbarAnn.order();
      enablement = Enablement.from(field, httpRequest);
    } else if (buttonAnn != null) {
      buttonStyle = buttonAnn.buttonStyle() != ButtonStyle.none ? buttonAnn.buttonStyle() : null;
      buttonColor = buttonAnn.buttonColor() != ButtonColor.none ? buttonAnn.buttonColor() : null;
      buttonSize = buttonAnn.buttonSize() != ButtonSize.none ? buttonAnn.buttonSize() : null;
      group = buttonAnn.group();
      groupPrimary = buttonAnn.groupPrimary();
      separatorBefore = buttonAnn.separatorBefore();
      order = buttonAnn.order();
      enablement = Enablement.from(field, httpRequest);
    }

    return new RawButton(
        getLabel(field),
        field.getName(),
        disabled,
        buttonStyle,
        buttonColor,
        buttonSize,
        group,
        groupPrimary,
        separatorBefore,
        order,
        enablement);
  }

  /** The grid a {@code @Button(forGrid)} method acts on; null for a page button. */
  static String forGrid(Method method) {
    var ann = MetaAnnotations.find(method, io.mateu.uidl.annotations.Button.class);
    return ann == null || ann.forGrid().isBlank() ? null : ann.forGrid().trim();
  }

  /**
   * The BULK BAR of the grid field {@code gridName} (design/backoffice-components.md §4): the
   * {@code @Button(forGrid = gridName)} methods of {@code instance}, grouped like any button row
   * (groups, submenus, sections). Inside a nested form ({@code prefix} not blank) the actions run
   * through the {@code nested-form-action-} scheme, like the grid's row selection.
   */
  static List<UserTrigger> getGridActions(
      Object instance, String gridName, String prefix, HttpRequest httpRequest) {
    if (instance == null || gridName == null) {
      return List.of();
    }
    var rawButtons =
        getAllMethods(instance.getClass()).stream()
            .filter(method -> gridName.equals(forGrid(method)))
            .filter(method -> isVisible(instance, method, httpRequest))
            .map(
                method ->
                    getRawButtonFromMethod(
                        method,
                        io.mateu.uidl.annotations.Button.class,
                        isDisabled(instance, method, httpRequest),
                        httpRequest))
            .map(
                r ->
                    prefix == null || prefix.isEmpty()
                        ? r
                        : new RawButton(
                            r.label(),
                            "nested-form-action-" + prefix + r.actionId(),
                            r.disabled(),
                            r.buttonStyle(),
                            r.buttonColor(),
                            r.buttonSize(),
                            r.group(),
                            r.groupPrimary(),
                            r.separatorBefore(),
                            r.order(),
                            r.enablement()))
            .toList();
    return new ArrayList<>(groupRawButtons(rawButtons));
  }

  static List<? extends UserTrigger> getFabs(Object instance, HttpRequest httpRequest) {
    return getAllMethods(instance.getClass()).stream()
        .filter(method -> MetaAnnotations.isPresent(method, Fab.class))
        .filter(
            method ->
                !(instance instanceof VisibilitySupplier vs)
                    || !vs.isHidden(method.getName(), httpRequest))
        .filter(method -> Authorizer.isVisible(method, httpRequest))
        .sorted(
            java.util.Comparator.comparingInt(
                method -> MetaAnnotations.find(method, Fab.class).order()))
        .map(
            method -> {
              var ann = MetaAnnotations.find(method, Fab.class);
              var buttonStyle =
                  ann.buttonStyle() != io.mateu.uidl.data.ButtonStyle.none
                      ? ann.buttonStyle()
                      : io.mateu.uidl.data.ButtonStyle.primary;
              return Button.builder()
                  .actionId(method.getName())
                  // the FAB's own label first (it was ignored), then @Label, then the method
                  .label(
                      ann.label().isBlank()
                          ? getLabelForMethod(method)
                          : TranslatorContext.translate(ann.label()))
                  .iconOnLeft(ann.icon())
                  .buttonStyle(buttonStyle)
                  .build();
            })
        .toList();
  }

  private static String getLabelForMethod(Method method) {
    // translated like a field's label (FieldMetadataExtractor): ${i18n.x} on a @Button/@Toolbar
    // method reached the wire raw
    if (MetaAnnotations.isPresent(method, Label.class)) {
      return TranslatorContext.translate(MetaAnnotations.find(method, Label.class).value());
    }
    return TranslatorContext.translate(toUpperCaseFirst(method.getName()));
  }
}
