package io.mateu.dtos;

import lombok.Builder;

/** Metadata for a html element */
@Builder
public record DialogDto(
    String id,
    String headerTitle,
    ComponentDto header,
    ComponentDto content,
    ComponentDto footer,
    boolean noPadding,
    boolean modeless,
    String top,
    String left,
    boolean draggable,
    String width,
    String height,
    boolean resizable,
    boolean closeButtonOnHeader,
    Object initialData,
    /**
     * The HOST state the dialog edits, as the host's state key prefix ({@code
     * conditions-prices-roomRates}): it edits a copy, its {@code bound-apply} action writes its
     * state back into the host under that prefix (leaving the host dirty) and {@code bound-cancel}
     * drops it. Null: the dialog has its own state.
     */
    String boundStatePath)
    implements ComponentMetadataDto {}
