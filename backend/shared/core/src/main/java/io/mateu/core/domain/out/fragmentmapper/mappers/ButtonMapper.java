package io.mateu.core.domain.out.fragmentmapper.mappers;

import static io.mateu.core.domain.BasicTypeChecker.isBasic;

import io.mateu.dtos.ButtonColorDto;
import io.mateu.dtos.ButtonDto;
import io.mateu.dtos.ButtonSizeDto;
import io.mateu.dtos.ButtonStyleDto;
import io.mateu.dtos.ButtonVariantDto;
import io.mateu.dtos.ClientSideComponentDto;
import io.mateu.uidl.data.Button;
import io.mateu.uidl.data.ButtonGroup;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Function;

public class ButtonMapper {

  public static ClientSideComponentDto mapButtonToDto(Button button) {
    return new ClientSideComponentDto(
        ButtonDto.builder()
            .buttonStyle(
                button.buttonStyle() != null
                    ? ButtonStyleDto.valueOf(button.buttonStyle().name())
                    : null)
            .color(button.color() != null ? ButtonColorDto.valueOf(button.color().name()) : null)
            .label(button.label())
            .actionId(io.mateu.core.domain.act.FluentHandlerButtons.actionIdOf(button))
            .size(button.size() != null ? ButtonSizeDto.valueOf(button.size().name()) : null)
            .variant(
                button.variant() != null ? ButtonVariantDto.valueOf(button.variant().name()) : null)
            .image(button.image())
            .autofocus(button.autofocus())
            .iconOnLeft(button.iconOnLeft())
            .iconOnRight(button.iconOnRight())
            .disabled(button.disabled())
            .shortcut(button.shortcut())
            .parameters(mapParameters(button.parameters()))
            .separatorBefore(button.separatorBefore())
            .route(routeOf(button))
            .rowsSelectedRequired(button.rowsSelectedRequired())
            .section(blankToNull(button.section()))
            .enabledWhen(blankToNull(button.enabledWhen()))
            .visibleWhen(blankToNull(button.visibleWhen()))
            .disabledReason(blankToNull(button.disabledReason()))
            .confirm(blankToNull(button.confirm()))
            .build(),
        button.id() != null ? button.id() : UUID.randomUUID().toString(),
        List.of(),
        button.style(),
        button.cssClasses(),
        null);
  }

  /**
   * A {@link ButtonGroup} placed in CONTENT (not a toolbar): the same wire shape a toolbar group
   * has — a {@code Button} whose {@code children} are the group's buttons — wrapped like any
   * content button. Before, the dispatcher had no branch for it and the group was dropped silently.
   */
  public static ClientSideComponentDto mapButtonGroupToDto(ButtonGroup group) {
    return new ClientSideComponentDto(
        groupToDto(group, b -> (ButtonDto) mapButtonToDto(b).metadata()),
        group.id() != null ? group.id() : UUID.randomUUID().toString(),
        List.of(),
        null,
        null,
        null);
  }

  /**
   * The wire shape of a {@link ButtonGroup}, wherever it sits: a {@code Button} carrying the
   * group's buttons as {@code children}. A dropdown has no action of its own (the group's label and
   * icons); a SPLIT button (a {@code primary}) is the primary button itself — its label, action,
   * route, look — with {@code split} set. {@code member} maps each button the way its surface does.
   */
  public static ButtonDto groupToDto(ButtonGroup group, Function<Button, ButtonDto> member) {
    var children = new java.util.ArrayList<ButtonDto>();
    (group.buttons() != null ? group.buttons() : List.<Button>of())
        .stream().filter(java.util.Objects::nonNull).map(member).forEach(children::add);
    addItems(group.items(), null, member, children);
    ButtonDto dto;
    if (group.primary() != null) {
      dto =
          member.apply(group.primary()).toBuilder()
              .children(children)
              .split(true)
              .separatorBefore(group.separatorBefore() || group.primary().separatorBefore())
              .build();
    } else {
      dto =
          ButtonDto.builder()
              .label(group.label())
              .iconOnLeft(group.iconOnLeft())
              .iconOnRight(group.iconOnRight())
              .separatorBefore(group.separatorBefore())
              .children(children)
              .build();
    }
    var builder = dto.toBuilder();
    if (blankToNull(group.section()) != null) builder.section(group.section());
    if (blankToNull(group.visibleWhen()) != null) builder.visibleWhen(group.visibleWhen());
    if (blankToNull(group.enabledWhen()) != null) builder.enabledWhen(group.enabledWhen());
    if (blankToNull(group.disabledReason()) != null) builder.disabledReason(group.disabledReason());
    return builder.build();
  }

  /**
   * A group's {@code items} as wire children: a button as its surface maps it, a nested group as a
   * submenu, an {@link ActionSection}'s items with its label as {@code section}, a {@link
   * MenuSeparator} as {@code separatorBefore} on the next item.
   */
  private static void addItems(
      List<? extends io.mateu.uidl.fluent.UserTrigger> items,
      String section,
      Function<Button, ButtonDto> member,
      List<ButtonDto> out) {
    if (items == null) {
      return;
    }
    boolean separator = false;
    for (var item : items) {
      ButtonDto dto = null;
      if (item instanceof io.mateu.uidl.data.MenuSeparator) {
        separator = true;
        continue;
      }
      if (item instanceof io.mateu.uidl.data.ActionSection actionSection) {
        var nested = new java.util.ArrayList<ButtonDto>();
        addItems(actionSection.items(), blankToNull(actionSection.label()), member, nested);
        if (separator && !nested.isEmpty()) {
          nested.set(0, nested.get(0).toBuilder().separatorBefore(true).build());
          separator = false;
        }
        out.addAll(nested);
        continue;
      }
      if (item instanceof ButtonGroup nestedGroup) {
        dto = groupToDto(nestedGroup, member);
      } else if (item instanceof Button button) {
        dto = member.apply(button);
      }
      if (dto == null) {
        continue;
      }
      var builder = dto.toBuilder();
      if (section != null && dto.section() == null) builder.section(section);
      if (separator) builder.separatorBefore(true);
      separator = false;
      out.add(builder.build());
    }
  }

  private static String blankToNull(String value) {
    return value == null || value.isBlank() ? null : value;
  }

  /**
   * A button whose {@code actionable} is a {@code RouteLink} NAVIGATES on the client — the button
   * form of a menu link — instead of running a server action. The route travels on the wire (with
   * its {@code ${state.x}} template intact, interpolated in the browser), so the same "New"/"Edit"/
   * "Back" button works on a pure-DSL page with no view model behind it.
   */
  private static String routeOf(Button button) {
    return button.actionable() instanceof io.mateu.uidl.data.RouteLink routeLink
        ? routeLink.route()
        : null;
  }

  private static Object mapParameters(Object parameters) {
    if (parameters == null) {
      return null;
    }
    if (isBasic(parameters)) {
      return Map.of("value", parameters);
    }
    return parameters;
  }
}
