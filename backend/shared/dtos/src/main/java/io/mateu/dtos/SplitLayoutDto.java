package io.mateu.dtos;

import lombok.Builder;

/**
 * Metadata for a split layout; its two children are the component's own. {@code masterWidth}: the
 * width the first one starts with. {@code masterLabel}: its name, which folds it behind a button
 * where there is no room for both.
 */
@Builder
public record SplitLayoutDto(
    OrientationDto orientation,
    SplitLayoutVariantDto variant,
    boolean fullWidth,
    @com.fasterxml.jackson.annotation.JsonInclude(
            com.fasterxml.jackson.annotation.JsonInclude.Include.NON_NULL)
        String masterWidth,
    @com.fasterxml.jackson.annotation.JsonInclude(
            com.fasterxml.jackson.annotation.JsonInclude.Include.NON_NULL)
        String masterLabel)
    implements ComponentMetadataDto {}
