"""Flow steps: navigation / events / overlays as data, each compiled to an existing UICommand."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any


# ── Flow steps (coherence-plan #3, Phase 2) ──────────────────────────────────
# The flow-step model: an action is a confirmable sequence of steps, and every v0 verb lowers 1:1
# to an existing UICommand, so a flow built from these runs on the CURRENT wire with no renderer
# change (mirrors io.mateu.uidl.fluent.Step in Java). The UICommand is built lazily to avoid a
# module-level dependency on mateu_ui.dtos.
@dataclass(frozen=True)
class FlowStep:
    """Base class for the v0 flow verbs. Subclasses implement ``to_command()``.

    ``when`` (Mateu 3.5, keyword-only): a condition in the rules' expression language, read when
    the step's turn comes; false skips the step. A flow with any condition, or a RunAction with
    branches, runs in the browser as one waiting flow; without them it travels as plain commands,
    as before (mirrors Java's Step.when / Step.waits)."""

    when: str | None = field(default=None, kw_only=True)

    def to_command(self):
        raise NotImplementedError

    def waits(self) -> bool:
        """Whether this step makes its flow one that waits: a condition, or (a RunAction) branches."""
        return bool(self.when and self.when.strip())


@dataclass(frozen=True)
class Navigate(FlowStep):
    """Navigate to a route."""

    route: str

    def to_command(self):
        from mateu_ui.dtos import UICommand

        return UICommand(target_component_id="ux_main", type="NavigateTo", data=self.route)


@dataclass(frozen=True)
class Emit(FlowStep):
    """Emit a named event on the app event bus (refinement R1), optionally with a payload."""

    event: str
    payload: object | None = None

    def to_command(self):
        from mateu_ui.dtos import UICommand

        return UICommand.dispatch_event(self.event, self.payload)


@dataclass(frozen=True)
class CloseOverlay(FlowStep):
    """Close the top overlay, optionally emitting a named result event as it closes."""

    event: str | None = None

    def to_command(self):
        from mateu_ui.dtos import UICommand

        return UICommand.close_modal(self.event)


@dataclass(frozen=True)
class RunAction(FlowStep):
    """Run a server action by id (the 'call the server' verb — needs a backend)."""

    action_id: str
    #: The steps run once the action ended well (None: none, and no waiting for it). Mateu 3.5.
    on_success: tuple[FlowStep, ...] | None = field(default=None, kw_only=True)
    #: The steps run once the action failed (None: none; the usual message still shows).
    on_error: tuple[FlowStep, ...] | None = field(default=None, kw_only=True)

    def to_command(self):
        from mateu_ui.dtos import UICommand

        return UICommand(target_component_id="ux_main", type="RunAction", data={"actionId": self.action_id})

    def waits(self) -> bool:
        return self.on_success is not None or self.on_error is not None or super().waits()


@dataclass(frozen=True)
class MarkClean(FlowStep):
    """Mark the current view clean (e.g. after a save) — suppresses the unsaved-changes guard."""

    def to_command(self):
        from mateu_ui.dtos import UICommand

        return UICommand(target_component_id="ux_main", type="MarkAsClean", data=None)


@dataclass(frozen=True)
class MarkDirty(FlowStep):
    """Mark the current view dirty — arms the unsaved-changes navigation guard."""

    def to_command(self):
        from mateu_ui.dtos import UICommand

        return UICommand(target_component_id="ux_main", type="MarkAsDirty", data=None)


@dataclass(frozen=True)
class Announce(FlowStep):
    """Tell assistive technology what happened (the Redwood ``announcement`` slot) through the
    page's polite live region — or the ASSERTIVE one when ``assertive`` (interrupts: errors only).
    Nothing is drawn. Lowers to the ``Announce`` command (Java's ``UICommand.announce`` /
    ``announceAssertive``)."""

    text: str
    assertive: bool = False

    def to_command(self):
        from mateu_ui.dtos import UICommand

        return (
            UICommand.announce_assertive(self.text)
            if self.assertive
            else UICommand.announce(self.text)
        )


#: The version of the ``Flow`` command's data (a new step type raises it).
FLOW_VERSION = 1


def flow_waits(steps) -> bool:
    """Whether a flow waits (a condition anywhere, or a RunAction with branches)."""
    return any(isinstance(s, FlowStep) and s.waits() for s in steps or ())


def flow_step_data(step: FlowStep) -> dict:
    """A step in the authored shape the ``Flow`` command carries (Java's ActionDtoMapper.flowStep)."""
    if isinstance(step, Navigate):
        out: dict[str, Any] = {"type": "Navigate", "route": step.route}
    elif isinstance(step, Emit):
        out = {"type": "Emit", "event": step.event}
        if step.payload is not None:
            out["payload"] = step.payload
    elif isinstance(step, CloseOverlay):
        out = {"type": "CloseOverlay"}
        if step.event is not None:
            out["event"] = step.event
    elif isinstance(step, RunAction):
        out = {"type": "RunAction", "actionId": step.action_id}
        if step.on_success is not None:
            out["onSuccess"] = [flow_step_data(s) for s in step.on_success]
        if step.on_error is not None:
            out["onError"] = [flow_step_data(s) for s in step.on_error]
    elif isinstance(step, MarkClean):
        out = {"type": "MarkClean"}
    elif isinstance(step, MarkDirty):
        out = {"type": "MarkDirty"}
    else:
        # a step the browser does not run in a flow (an unreadable branch, Announce): it then runs
        # none of the flow rather than a part of it
        out = {"type": getattr(step, "flow_type", type(step).__name__)}
    if step.when and step.when.strip():
        out["when"] = step.when
    return out


@dataclass(frozen=True)
class UnreadableStep(FlowStep):
    """What a branch that is not a list becomes: the browser refuses the whole flow."""

    flow_type: str = "Unreadable"

    def waits(self) -> bool:
        return True


def flow_commands(steps, lower) -> list | None:
    """A flow's commands on the wire: each step lowered (``lower``) as before, or ONE ``Flow``
    command carrying the authored steps when it waits — which a renderer that does not know it
    ignores (its button does nothing). None when there are no steps."""
    steps = [s for s in steps or () if s is not None]
    if not steps:
        return None
    if not flow_waits(steps):
        return [lower(s) for s in steps]
    from mateu_ui.core.version_skew import note_flow_served
    from mateu_ui.dtos import UICommand

    note_flow_served()
    return [UICommand(target_component_id=None, type="Flow",
                      data={"v": FLOW_VERSION, "steps": [flow_step_data(s) for s in steps]})]


def returned_step(step: FlowStep) -> FlowStep:
    """A step returned from a method runs as the one command it lowers to; one that waits is refused
    rather than lowered without its branches or condition (Java's CommandMapper.returnedStep)."""
    if step.waits():
        raise ValueError(
            "A step with on_success, on_error or when can not be returned from a method: declare the"
            " flow on an action (the action catalogue or the YAML steps) and return a RunAction of"
            " that action instead."
        )
    return step
