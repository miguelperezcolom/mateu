package io.mateu.core.application.runaction;

import io.mateu.dtos.MessageDto;
import io.mateu.dtos.UIFragmentActionDto;
import io.mateu.dtos.UIFragmentDto;
import io.mateu.dtos.UIIncrementDto;
import java.util.List;
import java.util.Map;

/**
 * The answer of a list with no parent (a record still being created, a page that gives it an empty
 * one): no rows, and nothing to do in it. Its store is not asked ({@link
 * io.mateu.core.domain.out.componentmapper.EmbeddedOrchestratorFieldBuilder}).
 */
final class NoParentAnswer {

  private NoParentAnswer() {}

  static UIIncrementDto to(RunActionCommand command, String said) {
    if (RunActionUseCase.RESTFETCH_ACTION.equals(command.actionId())) {
      return UIIncrementDto.builder()
          .appData(Map.of(RunActionUseCase.RESTFETCH_KEY, List.of()))
          .build();
    }
    if ("search".equals(command.actionId())) {
      var size =
          command.componentState() != null
                  && command.componentState().get("size") instanceof Number number
              ? number.intValue()
              : 10;
      var page =
          Map.of("content", List.of(), "pageSize", size, "pageNumber", 0, "totalElements", 0);
      return UIIncrementDto.builder()
          .fragments(
              List.of(
                  new UIFragmentDto(
                      command.initiatorComponentId(),
                      null,
                      null,
                      Map.of("crud", Map.of("page", page)),
                      UIFragmentActionDto.Replace,
                      null)))
          .build();
    }
    return UIIncrementDto.builder()
        .messages(List.of(MessageDto.builder().text(said).build()))
        .build();
  }
}
