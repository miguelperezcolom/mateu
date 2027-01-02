package io.mateu.dtos;

import java.util.List;
import lombok.Builder;

/** One entry of a {@link MessageListDto}. */
@Builder
public record MessageListItemDto(
    String text,
    String userName,
    String time,
    String userImg,
    String userAbbr,
    Integer userColorIndex,
    @com.fasterxml.jackson.annotation.JsonInclude(
            com.fasterxml.jackson.annotation.JsonInclude.Include.NON_NULL)
        String id,
    /** On the side of whoever is reading. */
    @com.fasterxml.jackson.annotation.JsonInclude(
            com.fasterxml.jackson.annotation.JsonInclude.Include.NON_DEFAULT)
        boolean mine,
    /** What it holds under its text. */
    @com.fasterxml.jackson.annotation.JsonInclude(
            com.fasterxml.jackson.annotation.JsonInclude.Include.NON_NULL)
        List<ComponentDto> content,
    @com.fasterxml.jackson.annotation.JsonInclude(
            com.fasterxml.jackson.annotation.JsonInclude.Include.NON_NULL)
        List<ComponentDto> actions,
    /** It is still being written. */
    @com.fasterxml.jackson.annotation.JsonInclude(
            com.fasterxml.jackson.annotation.JsonInclude.Include.NON_DEFAULT)
        boolean writing) {}
