package io.mateu.dtos;

/**
 * A key figure of a page's header
 *
 * @param title what it measures
 * @param text its value
 * @param tone info, success, warning or danger; null for none
 * @param dataType date, dateTime, time or money: {@code text} is a plain value (an ISO date, {@code
 *     1552.0 EUR}) the client writes in the UI's locale; null for a text to show as it comes
 * @param locale the amount's own locale, when it has one; null for the UI's
 */
public record KPIDto(
    String title,
    String text,
    String style,
    String cssClasses,
    String tone,
    String dataType,
    String locale)
    implements ComponentMetadataDto {}
