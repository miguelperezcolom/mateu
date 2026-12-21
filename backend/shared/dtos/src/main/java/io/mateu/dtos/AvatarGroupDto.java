package io.mateu.dtos;

import com.fasterxml.jackson.annotation.JsonInclude;
import java.util.List;

/**
 * Metadata for a group of avatars. {@code maxItemsVisible}: how many avatars are drawn before the
 * "+N" chip; 0 = no limit, and then the member is left OUT of the wire — absent is the unambiguous
 * "no limit" (a literal 0 was read as a limit by a renderer: 1 avatar + "+2").
 */
public record AvatarGroupDto(
    List<AvatarDto> avatars, @JsonInclude(JsonInclude.Include.NON_DEFAULT) int maxItemsVisible)
    implements ComponentMetadataDto {}
