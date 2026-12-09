package io.mateu.dtos;

import lombok.Builder;

/** The icon a listing cell shows for one value: icon name, tone and accessible label. */
@Builder
public record IconSpecDto(String icon, String tone, String label) {}
