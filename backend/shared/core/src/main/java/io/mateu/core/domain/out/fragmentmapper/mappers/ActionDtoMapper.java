package io.mateu.core.domain.out.fragmentmapper.mappers;

import io.mateu.dtos.ActionDto;
import io.mateu.dtos.ConfirmationTextsDto;
import io.mateu.dtos.CustomEventDto;
import io.mateu.dtos.UICommandDto;
import io.mateu.dtos.UICommandTypeDto;
import io.mateu.uidl.fluent.Action;
import io.mateu.uidl.fluent.ConfirmationTexts;
import io.mateu.uidl.fluent.Step;
import java.util.List;

final class ActionDtoMapper {

  /** Delegates to the record's own factory — the conversion is pure uidl, the DTOs are ours. */
  static Action mapToAction(io.mateu.uidl.annotations.Action annotation) {
    return Action.of(annotation);
  }

  static ActionDto mapAction(Action action) {
    return mapAction(action, null);
  }

  static ActionDto mapAction(Action action, io.mateu.uidl.interfaces.HttpRequest httpRequest) {
    return ActionDto.builder()
        .id(action.id())
        .confirmationRequired(action.confirmationRequired())
        .validationRequired(action.validationRequired())
        .fieldsToValidate(action.fieldsToValidate())
        .bubble(action.bubble())
        .background(action.background())
        .confirmationTexts(mapConfirmationTexts(action.confirmationTexts()))
        .rowsSelectedRequired(action.rowsSelectedRequired())
        .href(action.href())
        .js(action.js())
        .customEvent(
            action.customEvent() != null
                ? new CustomEventDto(
                    action.customEvent().eventName(),
                    DataMapper.readableValue(action.customEvent().detail(), httpRequest))
                : null)
        .sse(action.sse())
        .shortcut(action.shortcut())
        .timeoutMillis(action.timeoutMillis())
        .idempotent(action.idempotent())
        .restAction(mapRestAction(action.restAction()))
        .commands(mapSteps(action.steps(), httpRequest))
        .offline(action.offline() == io.mateu.uidl.annotations.OfflinePolicy.QUEUE ? "queue" : null)
        .busyLabel(busyLabelOf(action))
        .build();
  }

  /** The busy label, translated like the button labels; null when unset or blank. */
  private static String busyLabelOf(Action action) {
    if (action.busyLabel() == null || action.busyLabel().isBlank()) {
      return null;
    }
    return io.mateu.core.domain.out.componentmapper.TranslatorContext.translate(
        action.busyLabel().trim());
  }

  /**
   * Lowers a declared flow (fluent {@code Action.steps}) to the wire commands the client runs
   * without a server round-trip. Null when there is no flow, so a normal action carries no commands
   * member. targetComponentId is left null: the frontend applies each command on the component that
   * fired the action.
   */
  private static List<UICommandDto> mapSteps(
      List<Step> steps, io.mateu.uidl.interfaces.HttpRequest httpRequest) {
    if (steps == null || steps.isEmpty()) {
      return null;
    }
    if (steps.stream().anyMatch(ActionDtoMapper::waitsAnywhere)) {
      // a flow that waits travels as ONE Flow command, which a renderer that does not know it
      // ignores: it never runs a success step after a failure nor a conditional step regardless
      io.mateu.core.infra.versioning.RendererCompatibility.noteFlowFor(
          httpRequest == null
              ? null
              : httpRequest.getHeaderValue(
                  io.mateu.core.infra.versioning.RendererCompatibility.HEADER));
      return List.of(
          new UICommandDto(
              null,
              UICommandTypeDto.Flow,
              java.util.Map.of("v", 1, "steps", flowSteps(steps, httpRequest))));
    }
    return steps.stream()
        .map(Step::toCommand)
        .map(
            command ->
                new UICommandDto(
                    null,
                    UICommandTypeDto.valueOf(command.type().name()),
                    DataMapper.readableData(command, httpRequest)))
        .toList();
  }

  /** Whether a step, or one in its branches, waits or carries a condition. */
  private static boolean waitsAnywhere(Step step) {
    return step != null && step.waits();
  }

  /** A flow's steps as the {@code Flow} command carries them: the authored shape. */
  private static List<java.util.Map<String, Object>> flowSteps(
      List<Step> steps, io.mateu.uidl.interfaces.HttpRequest httpRequest) {
    if (steps == null) {
      return List.of();
    }
    return steps.stream()
        .filter(java.util.Objects::nonNull)
        .map(step -> flowStep(step, httpRequest))
        .toList();
  }

  private static java.util.Map<String, Object> flowStep(
      Step step, io.mateu.uidl.interfaces.HttpRequest httpRequest) {
    var out = new java.util.LinkedHashMap<String, Object>();
    switch (step) {
      case Step.Navigate navigate -> {
        out.put("type", "Navigate");
        out.put("route", navigate.route());
      }
      case Step.Emit emit -> {
        out.put("type", "Emit");
        out.put("event", emit.event());
        if (emit.payload() != null) {
          out.put("payload", DataMapper.readableValue(emit.payload(), httpRequest));
        }
      }
      case Step.CloseOverlay close -> {
        out.put("type", "CloseOverlay");
        if (close.event() != null) {
          out.put("event", close.event());
        }
      }
      case Step.RunAction run -> {
        out.put("type", "RunAction");
        out.put("actionId", run.actionId());
        if (run.onSuccess() != null) {
          out.put("onSuccess", flowSteps(run.onSuccess(), httpRequest));
        }
        if (run.onError() != null) {
          out.put("onError", flowSteps(run.onError(), httpRequest));
        }
      }
      case Step.MarkClean ignored -> out.put("type", "MarkClean");
      case Step.MarkDirty ignored -> out.put("type", "MarkDirty");
    }
    if (step.when() != null && !step.when().isBlank()) {
      out.put("when", step.when());
    }
    return out;
  }

  private static io.mateu.dtos.RestActionDto mapRestAction(
      io.mateu.uidl.data.RestAction restAction) {
    if (restAction == null) {
      return null;
    }
    var sourceDto = FieldMapper.mapRestDataSource(restAction.source());
    return new io.mateu.dtos.RestActionDto(
        sourceDto,
        restAction.successMessage(),
        restAction.resultPath(),
        restAction.successRoute(),
        restAction.forEachSelectedRow());
  }

  private static ConfirmationTextsDto mapConfirmationTexts(ConfirmationTexts confirmationTexts) {
    if (confirmationTexts == null) {
      return null;
    }
    return new ConfirmationTextsDto(
        confirmationTexts.title(),
        confirmationTexts.message(),
        confirmationTexts.confirmationText(),
        confirmationTexts.denialText());
  }
}
