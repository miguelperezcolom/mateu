package io.mateu.dtos;

import lombok.Builder;

/** Something about some lines of a {@link CodeDto}, drawn under the last one of them. */
@Builder
public record CodeNoteDto(
    int line,
    /** Only when it is another line. */
    @com.fasterxml.jackson.annotation.JsonInclude(
            com.fasterxml.jackson.annotation.JsonInclude.Include.NON_NULL)
        Integer endLine,
    @com.fasterxml.jackson.annotation.JsonInclude(
            com.fasterxml.jackson.annotation.JsonInclude.Include.NON_NULL)
        String side,
    /** None: the lines are only marked. */
    @com.fasterxml.jackson.annotation.JsonInclude(
            com.fasterxml.jackson.annotation.JsonInclude.Include.NON_NULL)
        ComponentDto content) {}
