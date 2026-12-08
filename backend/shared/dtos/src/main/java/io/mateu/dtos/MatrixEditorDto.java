package io.mateu.dtos;

import lombok.Builder;

@Builder
public record MatrixEditorDto(String type, Double min, Double max, Double step) {}
