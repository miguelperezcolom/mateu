package io.mateu.dtos;

import lombok.Builder;

/**
 * A layer of a matrix grid: one of the values each cell holds ({@code MatrixCellDto.values}, by
 * {@code id}); the user picks the layers shown. {@code hidden} starts it unticked.
 */
@Builder
public record MatrixLayerDto(
    String id, String label, boolean editable, boolean hidden, MatrixEditorDto editor) {}
