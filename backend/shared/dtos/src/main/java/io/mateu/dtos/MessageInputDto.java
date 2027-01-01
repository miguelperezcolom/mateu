package io.mateu.dtos;

import lombok.Builder;

/** Chat-style message input; submitting fires {@code actionId} with the text as {@code message}. */
@Builder
public record MessageInputDto(
    String actionId,
    @com.fasterxml.jackson.annotation.JsonInclude(
            com.fasterxml.jackson.annotation.JsonInclude.Include.NON_NULL)
        String placeholder,
    /** Files can be attached; they travel as {@code files}: {@code [{id, name}]}. */
    @com.fasterxml.jackson.annotation.JsonInclude(
            com.fasterxml.jackson.annotation.JsonInclude.Include.NON_DEFAULT)
        boolean attachments,
    /** Stop takes the place of Send. */
    @com.fasterxml.jackson.annotation.JsonInclude(
            com.fasterxml.jackson.annotation.JsonInclude.Include.NON_DEFAULT)
        boolean busy,
    @com.fasterxml.jackson.annotation.JsonInclude(
            com.fasterxml.jackson.annotation.JsonInclude.Include.NON_NULL)
        String stopActionId,
    /** What the box is given to start from; each new text replaces what was written. */
    @com.fasterxml.jackson.annotation.JsonInclude(
            com.fasterxml.jackson.annotation.JsonInclude.Include.NON_NULL)
        String text)
    implements ComponentMetadataDto {}
