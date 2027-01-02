"""Wizard navigation: next/back/go-to-step and the completion action (Java's WizardActionDispatcher)."""

from __future__ import annotations

from mateu_ui.dtos import UICommand, UIIncrement
from mateu_ui.uidl import Draftable, Hidden, Label, Message, MessageVariant, Required, Step, Wizard
from mateu_ui.uidl.progress import LongTaskRun

from ..reflection import view_fields
from .. import action_guard
from ..mapper.wizard import (
    completing_step,
    completion_method,
    completion_offered_early,
    has_next_step,
    next_applicable,
    previous_applicable,
    step_applies,
)
from ..naming import camel_case, humanize
from ..validation import editable
from ..awaiting import awaited
from ._base import MixinBase
from ._common import RunActionRq


class WizardHandlerMixin(MixinBase):
    # ── Wizard ─────────────────────────────────────────────────────────────────
    def handle_wizard(self, type_, rq: RunActionRq) -> UIIncrement:
        wizard = type_()
        self.bind_state(wizard, rq.component_state)
        step = self.step_of(rq)
        steps = [(f.marker(Step).step if f.has(Step) else 1) for f in view_fields(type_)]
        total = max(steps, default=1)
        # the component's route is the one the request consumed, as for any routed view (Java's
        # wire; contract.map_view)
        route = rq.consumed_route or "_empty"

        # A Draftable wizard opened afresh (no position in the state yet) resumes on the step the
        # user left (the Redwood guided-process resumeStepId).
        if isinstance(wizard, Draftable) and not rq.action_id and "__step" not in (
            rq.component_state or {}
        ):
            resume = wizard.resume_step()
            last = total - 1 if completion_method(type_) is not None else total
            if isinstance(resume, int) and not isinstance(resume, bool) and 1 <= resume <= last:
                step = resume

        list_action = self.list_field_action(type_, rq.action_id)
        if list_action is not None:
            # a grid field of the step: its row editing never leaves the step
            return self.handle_list_field_action(type_, *list_action, rq)
        if rq.action_id and rq.action_id.startswith(("search-", "codesearch-")):
            on_step = [f for f in view_fields(type_) if (f.marker(Step).step if f.has(Step) else 1) == step]
            if rq.action_id.startswith("search-"):
                return self.field_search(wizard, rq, only=on_step)
            return self.field_code_search(type_, rq, wizard, on_step)
        completion = completion_method(type_)
        if completion is not None and rq.action_id == camel_case(completion[0]):
            # The completion action (from the penultimate step, or earlier from its
            # available_from_step): run it over the bound state of every step, then show the
            # read-only result step (Java's WizardActionDispatcher).
            if step != completing_step(type_, wizard, total) and not completion_offered_early(
                type_, step, total, wizard
            ):
                return self.error("The wizard cannot complete from this step")
            refused = self._required_missing(type_, wizard, step)
            if refused is not None:
                return refused
            veto = wizard.before_step_navigate(step, total)
            if veto is not None:
                return self._vetoed(type_, wizard, veto, route, step, rq)
            fn = getattr(wizard, completion[0])
            action_guard.ensure_may_invoke(self.mapper, type_, fn, rq.action_id)
            outcome = awaited(fn())
            if isinstance(outcome, LongTaskRun):
                # A streamed completion (a LongTask's progress) is not the answer, it is the way
                # to it: once the task is over the wizard lands on its result step — built then,
                # so it shows whatever the work set while it ran. A task that reports an error
                # stays on the step (Java's WizardActionDispatcher).
                return self._long_task(outcome, rq, then=lambda: self.fragment_response(
                    self.record_title(type_, wizard), self.mapper.map_wizard(type_, wizard, route, total), rq
                ))
            # Done: nothing, or a message that is no error or the wizard itself with nothing else to look at
            # first (an error, a dialog, a page). Commands and routes go along with it (Java's
            # WizardActionDispatcher). Anything else is the answer, and the wizard stays on its step.
            said = [] if outcome is None else (
                list(outcome) if isinstance(outcome, (list, tuple)) else [outcome])

            def succeeded(a) -> bool:
                return a is wizard or (isinstance(a, Message) and a.variant != MessageVariant.ERROR)

            if said and not (any(succeeded(a) for a in said)
                             and all(succeeded(a) or isinstance(a, UICommand) for a in said)):
                return self.map_result(outcome, rq)
            response = self.fragment_response(
                self.record_title(type_, wizard), self.mapper.map_wizard(type_, wizard, route, total), rq
            )
            rest = [a for a in said if a is not wizard]
            if rest:
                extra = self.map_result(rest, rq)
                # something is said with it: the page did not change its name (Java's wire)
                kept = [c for c in response.commands if c.type != "SetWindowTitle"]
                response = response.model_copy(
                    update={
                        "messages": list(response.messages) + list(extra.messages),
                        "commands": kept + list(extra.commands),
                    }
                )
            return response
        if completion is not None and rq.action_id == "next" and step >= completing_step(
            type_, wizard, total
        ):
            # a completion wizard never reaches its result step by Next: only the action leads there
            return self.fragment_response(self.record_title(type_, wizard), self.mapper.map_wizard(type_, wizard, route, step), rq)
        if rq.action_id == "skip":
            # the user leaves this step for later: keep what was typed (already bound), require
            # nothing — only on a skippable step whose Skip is enabled (enforced server-side too)
            if (
                wizard.step_skippable(step)
                and wizard.display().skip.enabled()
                and has_next_step(type_, step, total, wizard)
            ):
                target = next_applicable(type_, wizard, step, total)
                if target is not None:
                    veto = wizard.before_step_navigate(step, target)
                    if veto is not None:
                        return self._vetoed(type_, wizard, veto, route, step, rq)
                    wizard.on_next(step, target)
                    step = target
        elif rq.action_id in ("saveDraft", "saveAndClose"):
            response = self._save_draft(wizard, rq)
            if response is not None:
                return response
        elif rq.action_id == "back":
            # branching: the steps that do not apply are skipped backward too
            target = previous_applicable(type_, wizard, step, total)
            if target is not None:
                veto = wizard.before_step_navigate(step, target)
                if veto is not None:
                    return self._vetoed(type_, wizard, veto, route, step, rq)
                step = target
        elif rq.action_id == "next" and (
            missing := self._required_missing(type_, wizard, step)
        ) is not None:
            return missing
        elif rq.action_id == "next" and next_applicable(type_, wizard, step, total) is None:
            return self.map_result(wizard.complete())
        elif rq.action_id == "next":
            target = next_applicable(type_, wizard, step, total)
            assert target is not None  # the branch above answered the completing "next"
            veto = wizard.before_step_navigate(step, target)
            if veto is not None:
                # cancelled: the answer is the response, the wizard stays where it was
                return self._vetoed(type_, wizard, veto, route, step, rq)
            wizard.on_next(step, target)
            step = target
        elif rq.action_id == "goToStep":
            # The drawer step pager's jump-to-step: `_stepId` = the bullet id "step-N"; jump only
            # BACKWARD (to an already-visited step) so we never skip a step's validation forward.
            target = self._go_to_step_target(rq)
            if (
                target is not None
                and 1 <= target < step
                and step_applies(type_, wizard, target, total)
            ):
                veto = wizard.before_step_navigate(step, target)
                if veto is not None:
                    return self._vetoed(type_, wizard, veto, route, step, rq)
                step = target
        elif rq.action_id:
            fn = self._wizard_method(type_, wizard, rq.action_id, step)
            if fn is not None:
                action_guard.ensure_may_invoke(self.mapper, type_, fn, rq.action_id, wizard)
                method = fn.__get__(wizard, type_)
                result = awaited(method(*self._build_arguments(method, rq)))
                return self._answer_over(type_, wizard, result, route, step, rq)
        return self.fragment_response(self.record_title(type_, wizard), self.mapper.map_wizard(type_, wizard, route, step), rq)

    def _wizard_method(self, type_, wizard, action_id: str, step: int):
        """The wizard's own method an action of its bars, triggers or step buttons runs, or None."""
        on_step = [f for f in view_fields(type_) if (f.marker(Step).step if f.has(Step) else 1) == step]
        return action_guard.resolve_action(
            type_, action_id,
            lambda: action_guard.advertised_ids(self.mapper, type_, wizard)
            | set(self.mapper.step_button_ids(wizard, on_step)),
        )

    def _vetoed(self, type_, wizard, veto, route: str, step: int, rq: RunActionRq) -> UIIncrement:
        """What ``before_step_navigate`` answered instead of moving: the wizard itself (alone or among
        others) is drawn again with its new state; anything else is the answer as it is, so a message
        leaves the screen as the user has it (Java's WizardActionDispatcher)."""
        if veto is wizard or (isinstance(veto, (list, tuple)) and any(item is wizard for item in veto)):
            return self._answer_over(type_, wizard, veto, route, step, rq)
        return self.map_result(veto, rq)

    def _answer_over(self, type_, wizard, result, route: str, step: int, rq: RunActionRq) -> UIIncrement:
        """What a method of the wizard answered, on the wizard: nothing or the wizard itself redraws
        it with its new state, a Message is said over it (Java's WizardActionDispatcher)."""

        def redrawn() -> UIIncrement:
            return self.fragment_response(
                self.record_title(type_, wizard), self.mapper.map_wizard(type_, wizard, route, step), rq
            )

        if result is None or result is wizard:
            return redrawn()
        items = list(result) if isinstance(result, (list, tuple)) else [result]
        rest = [item for item in items if item is not wizard]
        if not all(isinstance(item, Message) for item in rest) and len(rest) == len(items):
            return self.map_result(result, rq)
        page = redrawn()
        if len(rest) == len(items):
            # only messages: the page did not change its name
            page = page.model_copy(update={"commands": [c for c in page.commands if c.type != "SetWindowTitle"]})
        extra = self.map_result(rest, rq)
        return page.model_copy(update={
            "messages": list(page.messages) + list(extra.messages),
            "commands": list(page.commands) + list(extra.commands),
        })

    def _required_missing(self, type_, wizard, step: int) -> UIIncrement | None:
        """An error naming the step's required fields left empty, or None. A step is left forward
        only with them filled in: the browser checks first (Next and the completion action are
        validationRequired) and the server checks again — the browser is neither trusted nor the
        only client (Java's WizardActionDispatcher.requiredMissing). Only the fields the caller
        sees and can edit are asked for."""
        missing = []
        for f in view_fields(type_):
            if (f.marker(Step).step if f.has(Step) else 1) != step or not f.has(Required):
                continue
            # a hidden field (the expression may show it only on the client) never stops the step
            if f.has(Hidden):
                continue
            if not self.mapper.visible(f) or not editable(self.mapper, type_, f):
                continue
            value = getattr(wizard, f.name, None)
            if value is None or (isinstance(value, str) and not value.strip()) or (
                isinstance(value, (list, tuple, set, dict)) and not value
            ):
                missing.append(self.mapper.T(f.marker(Label).value if f.has(Label) else humanize(f.name)))
        if not missing:
            return None
        return self.error(self.mapper.T("Fill in the required fields") + ": " + ", ".join(missing))

    def _save_draft(self, wizard, rq: RunActionRq) -> UIIncrement | None:
        """Save / Save and close of a Draftable wizard: the state is already bound and is NEVER
        validated (a draft may be incomplete). None = not available (not Draftable, or the
        affordance is off/disabled) — the wizard just re-renders where it is."""
        if not isinstance(wizard, Draftable) or not isinstance(wizard, Wizard):
            return None
        display = wizard.display()
        toggle = display.save_draft if rq.action_id == "saveDraft" else display.save_and_close
        if not toggle.enabled():
            return None
        saved = wizard.save_draft()
        if rq.action_id == "saveDraft":
            return self.map_result(
                saved if saved is not None else Message(self.mapper.T("Draft saved")), rq
            )
        default_toast = saved if isinstance(saved, Message) else Message(self.mapper.T("Draft saved"))
        return self.map_result(
            self._closing_answer(default_toast, wizard.close_draft(), self.target(rq)), rq
        )

    @staticmethod
    def _closing_answer(default_toast: Message, close, target: str) -> list:
        """The answer of "Save and close" (mirrors Java's WizardActionDispatcher.closingAnswer):
        the page is marked clean, then what close_draft returned decides the rest. Only a route
        (a str) navigates; None lands on "/"; a Message is shown INSTEAD of the default toast and
        the default landing applies; a UICommand or anything else is applied as such — it is
        never turned into a URL."""
        answer: list = [
            close if isinstance(close, Message) else default_toast,
            UICommand(target_component_id=target, type="MarkAsClean", data=None),
        ]
        if close is None or isinstance(close, Message):
            answer.append(UICommand(target_component_id=target, type="NavigateTo", data="/"))
        elif isinstance(close, str):
            answer.append(UICommand(target_component_id=target, type="NavigateTo", data=close))
        elif isinstance(close, (list, tuple)):
            answer.extend(close)
        else:
            answer.append(close)
        return answer

    @staticmethod
    def _go_to_step_target(rq: RunActionRq) -> int | None:
        params = rq.parameters or {}
        sid = params.get("_stepId") if isinstance(params, dict) else None
        if isinstance(sid, str) and sid.startswith("step-"):
            try:
                return int(sid[5:])
            except ValueError:
                return None
        return None

    @staticmethod
    def step_of(rq: RunActionRq) -> int:
        v = rq.component_state.get("__step")
        return int(v) if isinstance(v, (int, float)) and not isinstance(v, bool) else 1
