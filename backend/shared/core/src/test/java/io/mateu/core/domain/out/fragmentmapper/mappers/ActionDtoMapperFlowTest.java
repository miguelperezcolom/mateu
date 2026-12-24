package io.mateu.core.domain.out.fragmentmapper.mappers;

import static org.assertj.core.api.Assertions.assertThat;

import io.mateu.dtos.UICommandTypeDto;
import io.mateu.uidl.fluent.Action;
import io.mateu.uidl.fluent.Step;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

/**
 * A declared flow travels as plain commands, exactly as before, unless it waits ({@code onSuccess}
 * / {@code onError}) or has a condition ({@code when}): then as ONE {@code Flow} command carrying
 * the authored steps, which a renderer that does not know it ignores
 * (conformance/client/flow-steps.json is what the renderers run of it).
 */
class ActionDtoMapperFlowTest {

  private static Action flow(Step... steps) {
    return Action.builder().id("saveOrder").steps(List.of(steps)).build();
  }

  @Test
  void aFlowThatDoesNotWaitStaysPlainCommands() {
    var dto =
        ActionDtoMapper.mapAction(
            flow(new Step.MarkClean(), new Step.Navigate("orders"), new Step.RunAction("refresh")));
    assertThat(dto.commands())
        .extracting(c -> c.type())
        .containsExactly(
            UICommandTypeDto.MarkAsClean, UICommandTypeDto.NavigateTo, UICommandTypeDto.RunAction);
  }

  @Test
  void aRunActionWithBranchesMakesTheWholeFlowOneFlowCommand() {
    var dto =
        ActionDtoMapper.mapAction(
            flow(
                new Step.RunAction("save")
                    .withOnSuccess(
                        new Step.MarkClean(),
                        new Step.Navigate("orders/${state.id}/lines")
                            .when("state.pendingLines > 0"),
                        new Step.Navigate("orders").when("!((state.pendingLines ?? 0) > 0)"))
                    .withOnError(),
                new Step.Emit("after")));
    assertThat(dto.commands()).hasSize(1);
    var command = dto.commands().get(0);
    assertThat(command.type()).isEqualTo(UICommandTypeDto.Flow);
    assertThat(command.targetComponentId()).isNull();
    assertThat(command.data())
        .isEqualTo(
            Map.of(
                "v",
                1,
                "steps",
                List.of(
                    Map.of(
                        "type",
                        "RunAction",
                        "actionId",
                        "save",
                        "onSuccess",
                        List.of(
                            Map.of("type", "MarkClean"),
                            Map.of(
                                "type",
                                "Navigate",
                                "route",
                                "orders/${state.id}/lines",
                                "when",
                                "state.pendingLines > 0"),
                            Map.of(
                                "type",
                                "Navigate",
                                "route",
                                "orders",
                                "when",
                                "!((state.pendingLines ?? 0) > 0)")),
                        "onError",
                        List.of()),
                    Map.of("type", "Emit", "event", "after"))));
  }

  @Test
  void aConditionAloneMakesItAFlowCommandToo() {
    var dto =
        ActionDtoMapper.mapAction(
            flow(
                new Step.RunAction("askDiscountReason").when("state.discount > 10"),
                new Step.RunAction("saveDiscount").when("!((state.discount ?? 0) > 10)")));
    assertThat(dto.commands()).hasSize(1);
    assertThat(dto.commands().get(0).type()).isEqualTo(UICommandTypeDto.Flow);
    @SuppressWarnings("unchecked")
    var steps =
        (List<Map<String, Object>>)
            ((Map<String, Object>) dto.commands().get(0).data()).get("steps");
    assertThat(steps)
        .extracting(s -> s.get("when"))
        .containsExactly("state.discount > 10", "!((state.discount ?? 0) > 10)");
    // a RunAction without branches carries none
    assertThat(steps.get(0)).doesNotContainKeys("onSuccess", "onError");
  }

  @Test
  void everyVerbKeepsItsDataInAFlow() {
    var dto =
        ActionDtoMapper.mapAction(
            flow(
                new Step.MarkDirty().when("true"),
                new Step.Emit("saved", Map.of("id", 7)),
                new Step.CloseOverlay("picked"),
                new Step.CloseOverlay()));
    @SuppressWarnings("unchecked")
    var steps =
        (List<Map<String, Object>>)
            ((Map<String, Object>) dto.commands().get(0).data()).get("steps");
    assertThat(steps)
        .containsExactly(
            Map.of("type", "MarkDirty", "when", "true"),
            Map.of("type", "Emit", "event", "saved", "payload", Map.of("id", 7)),
            Map.of("type", "CloseOverlay", "event", "picked"),
            Map.of("type", "CloseOverlay"));
  }

  @Test
  void aBlankConditionIsNoCondition() {
    var dto = ActionDtoMapper.mapAction(flow(new Step.Navigate("orders").when("  ")));
    assertThat(dto.commands())
        .extracting(c -> c.type())
        .containsExactly(UICommandTypeDto.NavigateTo);
  }

  @Test
  void theOldConstructorsStillBuildTheSameSteps() {
    assertThat(new Step.RunAction("x")).isEqualTo(new Step.RunAction("x", null, null, null));
    assertThat(new Step.Emit("e", 1)).isEqualTo(new Step.Emit("e", 1, null));
    assertThat(new Step.MarkClean().waits()).isFalse();
    assertThat(new Step.RunAction("x").withOnError().waits()).isTrue();
  }
}
