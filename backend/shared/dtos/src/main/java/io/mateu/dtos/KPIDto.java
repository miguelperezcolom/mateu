package io.mateu.dtos;

/**
 * A key figure of a page's header
 *
 * @param title what it measures
 * @param text its value
 * @param tone info, success, warning or danger; null for none
 */
public record KPIDto(String title, String text, String style, String cssClasses, String tone)
    implements ComponentMetadataDto {}
