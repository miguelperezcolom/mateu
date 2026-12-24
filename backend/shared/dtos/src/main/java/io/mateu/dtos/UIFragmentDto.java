package io.mateu.dtos;

import com.fasterxml.jackson.annotation.JsonInclude;
import lombok.Builder;
import lombok.With;

/**
 * UI update
 *
 * @param targetComponentId where to place this items
 * @param component New items
 * @param data data
 * @param sameRecord in the answer to an action of a page with a part that loads after it: whether
 *     the state is of the same record the request was of. Absent when the server cannot be sure
 */
@Builder
@With
public record UIFragmentDto(
    String targetComponentId,
    ComponentDto component,
    Object state,
    Object data,
    UIFragmentActionDto action,
    String containerId,
    @JsonInclude(JsonInclude.Include.NON_NULL) Boolean sameRecord) {

  public UIFragmentDto(
      String targetComponentId,
      ComponentDto component,
      Object state,
      Object data,
      UIFragmentActionDto action,
      String containerId) {
    this(targetComponentId, component, state, data, action, containerId, null);
  }
}
