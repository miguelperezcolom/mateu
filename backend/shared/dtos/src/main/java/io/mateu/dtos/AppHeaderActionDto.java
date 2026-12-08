package io.mateu.dtos;

import java.util.List;
import lombok.Builder;

/** An action button on the app header, next to the app-context selectors. */
@Builder(toBuilder = true)
public record AppHeaderActionDto(
    String actionId,
    String label,
    String icon,
    List<AppHeaderActionDto> children,
    /** Where the button navigates inside the app (a data-authored shell); null runs actionId. */
    String route,
    /** The heading of the section it belongs to inside its dropdown. */
    @com.fasterxml.jackson.annotation.JsonInclude(
            com.fasterxml.jackson.annotation.JsonInclude.Include.NON_NULL)
        String section,
    /** A line before it. */
    @com.fasterxml.jackson.annotation.JsonInclude(
            com.fasterxml.jackson.annotation.JsonInclude.Include.NON_DEFAULT)
        boolean separatorBefore,
    /** Disabled by the server. */
    @com.fasterxml.jackson.annotation.JsonInclude(
            com.fasterxml.jackson.annotation.JsonInclude.Include.NON_DEFAULT)
        boolean disabled,
    /** Why it is disabled. */
    @com.fasterxml.jackson.annotation.JsonInclude(
            com.fasterxml.jackson.annotation.JsonInclude.Include.NON_NULL)
        String disabledReason,
    /** A question confirmed before it runs. */
    @com.fasterxml.jackson.annotation.JsonInclude(
            com.fasterxml.jackson.annotation.JsonInclude.Include.NON_NULL)
        String confirm,
    /** Expression over appState/appData: falsy, disabled. */
    @com.fasterxml.jackson.annotation.JsonInclude(
            com.fasterxml.jackson.annotation.JsonInclude.Include.NON_NULL)
        String enabledWhen,
    /** Expression over appState/appData: falsy, not drawn. */
    @com.fasterxml.jackson.annotation.JsonInclude(
            com.fasterxml.jackson.annotation.JsonInclude.Include.NON_NULL)
        String visibleWhen) {}
