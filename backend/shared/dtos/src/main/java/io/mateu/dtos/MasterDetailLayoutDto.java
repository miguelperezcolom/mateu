package io.mateu.dtos;

import lombok.Builder;

/**
 * Metadata for a master/detail layout: the master is its first child, the detail its second. {@code
 * orientation} vertical puts the detail BELOW the master; absent = beside it. {@code variant} is
 * the divider's look, as on a {@code SplitLayout} (absent = the renderer's default).
 */
@Builder
public record MasterDetailLayoutDto(OrientationDto orientation, SplitLayoutVariantDto variant)
    implements ComponentMetadataDto {}
