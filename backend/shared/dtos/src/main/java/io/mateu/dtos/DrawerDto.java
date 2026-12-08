package io.mateu.dtos;

import lombok.Builder;

/** Metadata for a side panel sliding in from an edge of the viewport */
@Builder
public record DrawerDto(
    String id,
    String headerTitle,
    String subtitle,
    ComponentDto header,
    ComponentDto content,
    ComponentDto footer,
    DrawerPositionDto position,
    String width,
    /** Standard drawer size ({@code "s"|"m"|"l"|"xl"}); {@code width} overrides it when set. */
    String size,
    /** When true, the drawer header shows a maximize button that bumps it to the next size up. */
    boolean maximizable,
    /**
     * Bottom drawer only: when true, a handle collapses the drawer to its header strip and expands
     * it back (the Redwood "expand/collapse" bottom-drawer behavior).
     */
    boolean collapsible,
    /** Previous/next peer-object arrows in the drawer header; null when none. */
    PeerNavDto peerNav,
    boolean noPadding,
    boolean modeless,
    /**
     * Layout (non-overlay) mode: the drawer docks to its edge and pushes the page content aside
     * (reflow) instead of floating over it with a backdrop. Implies non-modal.
     */
    boolean layout,
    Object initialData,
    /**
     * The HOST state the drawer edits, as the host's state key prefix ({@code
     * conditions-prices-roomRates}): it edits a copy, its {@code bound-apply} action writes its
     * state back into the host under that prefix (leaving the host dirty) and {@code bound-cancel}
     * drops it. Null: the drawer has its own state.
     */
    String boundStatePath)
    implements ComponentMetadataDto {}
