package io.mateu.dtos;

import java.util.List;
import lombok.Builder;

/** A button */
@Builder(toBuilder = true)
public record ButtonDto(
    String label,
    String iconOnLeft,
    String iconOnRight,
    String image,
    ButtonColorDto color,
    ButtonVariantDto variant,
    ButtonStyleDto buttonStyle,
    ButtonSizeDto size,
    boolean autofocus,
    boolean disabled,
    String actionId,
    Object parameters,
    String shortcut,
    boolean separatorBefore,
    List<ButtonDto> children,
    /**
     * A route this button NAVIGATES to on the client, instead of running an action on the server —
     * the button counterpart of a listing's {@code rowRoute} or a menu {@code RouteLink}. Set from
     * a {@code RouteLink} actionable; the client interpolates {@code ${state.x}} against the page
     * state and dispatches the shell's navigate pair. A plain action button leaves it null.
     */
    String route,
    /**
     * The button's action needs selected listing rows (a bulk action): the renderer disables it
     * while nothing is selected. On the button itself, so no renderer has to find the advertised
     * action by id — the dispatched id and the advertised one are not always the same string.
     */
    boolean rowsSelectedRequired,
    /**
     * A SPLIT button: this button runs its own action (or follows its route) and an adjacent ▾
     * opens its {@code children}. False with {@code children}: a dropdown whose trigger only opens
     * the menu (a {@code ButtonGroup} with no primary).
     */
    boolean split,
    /** The heading of the section this item belongs to inside its menu. */
    @com.fasterxml.jackson.annotation.JsonInclude(
            com.fasterxml.jackson.annotation.JsonInclude.Include.NON_NULL)
        String section,
    /** Expression: falsy, the item is disabled (re-checked by the server). */
    @com.fasterxml.jackson.annotation.JsonInclude(
            com.fasterxml.jackson.annotation.JsonInclude.Include.NON_NULL)
        String enabledWhen,
    /** Expression: falsy, the item is not drawn. */
    @com.fasterxml.jackson.annotation.JsonInclude(
            com.fasterxml.jackson.annotation.JsonInclude.Include.NON_NULL)
        String visibleWhen,
    /** Why it is disabled ({@code ${…}}): tooltip and accessible description. */
    @com.fasterxml.jackson.annotation.JsonInclude(
            com.fasterxml.jackson.annotation.JsonInclude.Include.NON_NULL)
        String disabledReason,
    /** A question ({@code ${…}}) the user confirms before the action is sent. */
    @com.fasterxml.jackson.annotation.JsonInclude(
            com.fasterxml.jackson.annotation.JsonInclude.Include.NON_NULL)
        String confirm)
    implements ComponentMetadataDto {}
