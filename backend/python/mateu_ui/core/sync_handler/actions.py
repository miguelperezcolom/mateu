"""Running a view action and mapping what it returns (Java's RunMethodActionRunner / FragmentListMapper / CommandMapper)."""

from __future__ import annotations

import typing
from typing import Any

import dataclasses
import inspect

from mateu_ui.dtos import (
    Banner as BannerDto,
    Message as MessageDto,
    UICommand,
    UIFragment,
    UIIncrement,
)
from mateu_ui.uidl import (
    components as fluent,
    ActionRequest,
    Document,
    FieldActionEvent,
    Multilingual,
    UserFacingException,
    FlowStep,
    Message,
    PageBanner,
    PageBanners,
    State,
)

from .. import row_buttons
from .. import action_guard, documents, field_actions, multilingual, nested_forms
from ..validation import editable
from mateu_ui.uidl.flow import returned_step
from ..naming import camel_case
from ..reflection import view_fields
from ..request_context import current_request
from ..awaiting import awaited
from ._base import MixinBase
from ._common import RunActionRq


class ActionHandlerMixin(MixinBase):
    def run_action(self, type_, instance, rq: RunActionRq, layout_override=None, rewrite=None) -> UIIncrement:
        """Runs a view action. The action id comes from the wire, so it only reaches a method
        DECLARED as an action (see :mod:`mateu_ui.core.action_guard`) and only when the caller
        passes its access gates; anything else answers 403."""
        if rq.action_id and rq.action_id.startswith(nested_forms.NESTED_ACTION_PREFIX):
            return self._run_nested_action(type_, instance, rq, layout_override)
        if rq.action_id and rq.action_id.startswith(multilingual.ACTION_PREFIX):
            target = self._translate_target(type_, rq.action_id)
            if target is not None:
                return self._translate(type_, target, rq)
        if rq.action_id and rq.action_id.startswith(field_actions.PREFIX):
            return self._run_field_action(type_, instance, instance, rq.action_id, rq, layout_override)
        fn = action_guard.resolve_action(
            type_, rq.action_id,
            lambda: action_guard.advertised_ids(self.mapper, type_, instance, layout_override),
        )
        if fn is None and (rq.action_id or "").startswith(row_buttons.PREFIX):
            fn = self._form_row_method(type_, (rq.action_id or "")[len(row_buttons.PREFIX):])
        if fn is None:
            action_guard.no_such_action(type_, rq.action_id)
        action_guard.ensure_may_invoke(self.mapper, type_, fn, rq.action_id, instance, layout_override)
        if _validated(fn):
            # a @button / @toolbar is advertised validation_required: the client checks the
            # form's constraints first, and the server does not take its word for it
            from ..validation import VALIDATION_TITLE, describe, form_violations

            broken = form_violations(self.mapper, type_, instance)
            if broken:
                raise UserFacingException(describe(broken), title=VALIDATION_TITLE)
            # the islands taking part in this save are saved first, with what they posted
            self.save_host_islands(type_, rq)
        method = fn.__get__(instance, type_)
        result = awaited(method(*self._build_arguments(method, rq)))
        if inspect.isgenerator(result) or inspect.isasyncgen(result):
            return self._streamed(result, type_, instance, rq, layout_override)
        if rewrite is not None:
            answered = rewrite(result)
            if answered is not None:
                return answered
        return self._answer(result, type_, instance, rq, layout_override)

    def _answer(self, result, type_, instance, rq: RunActionRq, layout_override=None) -> UIIncrement:
        """What a view action answered (or one of the items it streams), as an increment."""
        if result is instance:
            # returning the view itself re-renders it in place with its new state (Java's
            # `return this`)
            return self.render(type_, instance, rq, layout_override)
        if isinstance(result, State):
            return self._answer_state(result.state, type_, instance, rq, layout_override)
        if isinstance(result, (list, tuple)) and any(item is instance or isinstance(item, State) for item in result):
            # the new state AND something else in one answer — `[self, Message("Saved")]`: the
            # view re-renders and the rest maps as usual, merged in order (Java's
            # FragmentListMapper over a returned Collection, .NET's RunAction). Mapped element by
            # element, the view itself maps to nothing: the toast showed, the screen did not change.
            merged = UIIncrement.of()
            for item in result:
                merged = _merge(merged, self._answer(item, type_, instance, rq, layout_override))
            return merged
        return self.map_result(result, rq)

    def _answer_state(self, state, type_, instance, rq: RunActionRq, layout_override=None) -> UIIncrement:
        """``State(x)``: only the state travels. The view's is the one a render of it would carry, so it
        holds nothing the caller may not read."""
        if state is instance:
            rendered = self.render(type_, instance, rq, layout_override)
            state = next((f.state for f in rendered.fragments if f.state is not None), {})
        return UIIncrement.of(fragments=[
            UIFragment(target_component_id=self.target(rq), state=state, action="ReplaceKeepData")])

    def _streamed(self, generator, type_, instance, rq: RunActionRq, layout_override=None) -> UIIncrement:
        """An action that is a generator (Java's ``Flux``): each item it yields is an answer of its own.
        The SSE endpoint streams them; the sync one runs it to the end."""
        from .. import error_boundary, page_scope, progress

        from . import aimed_at_the_initiator

        items = progress.items_of(generator)
        end = object()
        step = page_scope.later(lambda: next(items, end))
        draw = page_scope.later(lambda item: self._answer(item, type_, instance, rq, layout_override))

        def increments():
            try:
                while (item := step()) is not end:
                    yield draw(item)
            finally:
                items.close()

        answers = increments()
        holder = progress.pending_streams.get()
        if holder is None:
            return progress.drain(answers)
        first = next(answers, None)

        def rest():
            try:
                for increment in answers:
                    yield self._as_the_caller_reads(increment)
            except Exception as error:  # noqa: BLE001 - the error boundary: the stream ends with it
                toast = error_boundary.describe(error, rq.action_id)
                yield UIIncrement.of(messages=[MessageDto(**toast)])
            finally:
                answers.close()

        holder.append(progress.Answers(
            self.store_inbox_messages(aimed_at_the_initiator(i, rq.initiator_component_id)) for i in rest()))
        return first if first is not None else UIIncrement.of()

    def _form_row_method(self, type_, name: str):
        """The form method a row button of one of its own lists runs: one the rows — as the server builds
        them — have a button for, or one declared as an action."""
        if not row_buttons.declared_by(type_) or name.startswith("_"):
            return None
        fn = action_guard.resolve_action(type_, name, lambda: set())
        if fn is not None:
            return fn
        fresh = type_()
        self._hydrated(fresh)
        if name not in row_buttons.offered(fresh):
            return None
        return action_guard.user_method(type_, name)

    def _run_nested_action(self, type_, instance, rq: RunActionRq, layout_override=None) -> UIIncrement:
        """``nested-form-action-<field>(-<field>)*-<method>``: a method of the nested data object a
        path of fields of the view holds (at any depth), run ON that object — already rehydrated
        from the request's state (Java's RunMethodActionRunner). The field must be a nested-form field the caller can see and the
        method a declared action of the nested class; anything else answers 403, a crafted id
        never reaches a view method."""
        segments = nested_forms.action_segments(rq.action_id or "")
        if segments is None:
            action_guard.deny(f"not a nested form action: {(rq.action_id or '')[:120]}")
        # `<field>(-<field>)*-<method>`: the path of nested forms down to the one whose method
        # runs (a sub-tab's action bar: nested-form-action-conditions-prices-applyRate). Each
        # segment is a field while another one follows; what is left is the method (which may
        # itself hold dashes: fieldaction-<field>-<method>).
        nested = instance
        consumed = 0
        while True:
            field_id = segments[consumed]
            field = _nested_field(type(nested), field_id)
            if field is None:
                if consumed == 0:
                    # a prefixed id naming no field of the view is a crafted request
                    action_guard.deny(f"nested form field not allowed: {field_id[:60]}")
                break
            if not nested_forms.is_nested_form_field(field) or not self.mapper.visible(field):
                action_guard.deny(f"nested form field not allowed: {field_id[:60]}")
            nested = nested_forms.nested_value(nested, field)
            if nested is None:
                action_guard.deny(f"nested form field not allowed: {field_id[:60]}")
            consumed += 1
            if (
                consumed >= len(segments) - 1
                or _nested_field(type(nested), segments[consumed]) is None
                or _names_method(type(nested), "-".join(segments[consumed:]))
            ):
                break
        method_id = "-".join(segments[consumed:])
        path = "-".join(segments[:consumed]) + "-"
        with nested_forms.running_at(path):
            return self._run_nested_method(type_, instance, nested, method_id, rq, layout_override)

    def _run_nested_method(self, type_, instance, nested, method_id: str, rq: RunActionRq,
                           layout_override=None) -> UIIncrement:
        """Runs ``method_id`` on the nested object a path of the view's fields reached."""
        nested_type = type(nested)
        if method_id.startswith(field_actions.PREFIX):
            # a field of the nested object declares the action: it runs on the nested object
            return self._run_field_action(nested_type, nested, instance, method_id, rq, layout_override)
        fn = action_guard.resolve_action(
            nested_type, method_id,
            lambda: action_guard.advertised_ids(self.mapper, nested_type, nested),
        )
        if fn is None:
            action_guard.no_such_action(type_, rq.action_id)
        action_guard.ensure_may_invoke(self.mapper, nested_type, fn, rq.action_id)
        if _validated(fn):
            # the client validated the whole PAGE (nested fields included) before a
            # validation_required action: the server re-checks the holding view
            from ..validation import VALIDATION_TITLE, describe, form_violations

            broken = form_violations(self.mapper, type_, instance)
            if broken:
                raise UserFacingException(describe(broken), title=VALIDATION_TITLE)
            self.save_host_islands(type_, rq)
        method = fn.__get__(nested, nested_type)
        result = awaited(method(*self._build_arguments(method, rq)))
        if result is nested or result is instance:
            return self.render(type_, instance, rq, layout_override)
        if isinstance(result, (list, tuple)) and any(item is nested or item is instance for item in result):
            rest = [item for item in result if item is not nested and item is not instance]
            rendered = self.render(type_, instance, rq, layout_override)
            return _merge(rendered, self.map_result(rest, rq)) if rest else rendered
        return self.map_result(result, rq)

    def save_host_islands(self, host_type, rq: RunActionRq) -> None:
        """Saves the ORCHESTRATOR islands that take part in the host's save — each with the state
        it posted under ``_islands.<key>`` — before the host's validated action runs (design A2,
        Java's HostSaveIslands.saveAll). A key naming no ``Inline(participates_in_host_save=True)``
        editable view of the host is refused (403): the client chooses no island to save. A refusal
        of an island (its constraints, a read-only view) stops the host's save."""
        from mateu_ui.uidl.editable_views import EditableView

        from .. import host_save_islands, scope_seals
        from ..mapper.crud_modes import without_hidden_inputs
        from ..validation import VALIDATION_TITLE, describe, form_violations

        posted = host_save_islands.posted_islands(rq.component_state)
        if not posted:
            return
        for key, island_state in posted.items():
            f = host_save_islands.field_at(host_type, key)
            if (
                f is None
                or not (isinstance(f.type, type) and issubclass(f.type, EditableView))
                or not _participates(f)
                or not self.mapper.visible(f)
            ):
                action_guard.deny(f"not an island taking part in the host's save: {key[:60]}")
            island_type = f.type
            action_guard.ensure_class_access(self.mapper, island_type)
            island_rq = rq.model_copy(update={"component_state": dict(island_state)})
            view = island_type()
            view.http_request = island_rq
            # what the host fixed for the island comes from its seal, as in the island's own requests
            fixed = scope_seals.fixed_scope(self.mapper, island_type, island_rq.model_copy(update={"route": None}), embedded=True)
            self.bind_state(view, scope_seals.trusted_state(island_rq.component_state, fixed), fixed=fixed)
            if fixed is not None:
                scope_seals.apply(view, fixed)
            if view.read_only():
                action_guard.deny(f"save: {island_type.__name__} is read-only")
            editor = view.editor()
            self.bind_state(editor, without_hidden_inputs(type(editor), island_rq.component_state, False), record=True, creating=False, by=view)
            broken = form_violations(self.mapper, type(editor), editor)
            if broken:
                raise UserFacingException(describe(broken), title=VALIDATION_TITLE)
            view.save(editor)

    @staticmethod
    def _translate_target(type_, action_id: str):
        """The Multilingual() field ``translate-<field>`` names on the view, or None."""
        name = action_id[len(multilingual.ACTION_PREFIX):]
        for f in view_fields(type_):
            if camel_case(f.name) == name and f.has(Multilingual):
                return f
        return None

    def _translate(self, type_, f, rq: RunActionRq) -> UIIncrement:
        """``translate-<field>`` (Java's TranslateFieldActionRunner): the translations of ``_text``
        (written in ``_from``) into ``_targets`` (a list or a comma list; none = every other language
        of the field), as ``data._translations`` — only the translations: the client merges them.
        Refused (403) when the field offers no translation, the caller may not edit it, or no
        translator is registered; a language the field does not have is a user-facing error."""
        support = multilingual.current()
        marker = f.marker(Multilingual)
        if support.translator is None or not marker.translatable or not editable(self.mapper, type_, f):
            action_guard.no_such_action(type_, rq.action_id)
        params = rq.parameters or {}
        text = str(params.get("_text") or "").strip()
        source = str(params.get("_from") or "").strip()
        languages = support.languages_of(f)
        if not source or source not in languages:
            raise UserFacingException(f"Unknown language: {source}")
        targets: list[str] = []
        for target in multilingual.targets_of(params.get("_targets")):
            if target in languages and target != source and target not in targets:
                targets.append(target)
        if not targets:
            targets = [lang for lang in languages if lang != source]
        translations: dict[str, str] = {}
        if text and targets:
            answer = support.translator.translate(text, source, list(targets)) or {}
            for language, translated in answer.items():
                if language in targets and translated is not None:
                    translations[language] = str(translated)
        return UIIncrement.of(
            fragments=[
                UIFragment(
                    target_component_id=self.target(rq),
                    data={multilingual.RESULT_KEY: translations},
                    action="Replace",
                )
            ]
        )

    def _run_field_action(self, target_type, target, instance, action_id: str, rq: RunActionRq,
                          layout_override=None) -> UIIncrement:
        """``fieldaction-<field>-<method>`` (``FieldAction()``): the method a field of
        ``target_type`` declares, on a field the caller sees — anything else is a crafted id and
        answers 403 (Java's ``RunMethodActionRunner.fieldActionMethod``). Declaring it on the field
        is what makes the method callable, so it needs no ``@action``; its own access decorators
        still apply. ``target`` is the view or, for a nested form's field, the nested object;
        ``instance`` the view, which re-renders when the method answers nothing (its new state
        travels back, as in Java)."""
        found = field_actions.find(target_type, action_id)
        if found is None:
            action_guard.no_such_action(type(instance), rq.action_id)
        field, declared = found
        action_guard.ensure_field_visible(self.mapper, target_type, field)
        fn = field_actions.method_of(target_type, declared)
        if fn is None:
            action_guard.no_such_action(type(instance), rq.action_id)
        action_guard.ensure_may_invoke(self.mapper, target_type, fn, rq.action_id)
        method = fn.__get__(target, target_type)
        result = awaited(method(*self._build_arguments(method, rq)))
        type_ = type(instance)
        if result is None or result is target or result is instance:
            return self.render(type_, instance, rq, layout_override)
        if isinstance(result, (list, tuple)) and any(item is target or item is instance for item in result):
            rest = [item for item in result if item is not target and item is not instance]
            rendered = self.render(type_, instance, rq, layout_override)
            return _merge(rendered, self.map_result(rest, rq)) if rest else rendered
        return self.map_result(result, rq)

    def _build_arguments(self, method, rq: RunActionRq) -> list:
        """Fills a method's parameters from the action request: a row-click's _clickedRow
        parameter is rebuilt into the parameter's annotated class (OnRowSelected() methods take
        the clicked row); anything unfillable is None (mirrors Java's
        RunMethodActionRunner.createParameters). Without _clickedRow, the row is read from the
        action's loose parameters — what the renderers send when a row is OPENED — taking only
        those named like a field of the parameter's class (mirrors Java's
        HttpRequest.getClickedRow)."""
        params = [
            p for p in inspect.signature(method).parameters.values()
            if p.kind in (p.POSITIONAL_OR_KEYWORD, p.POSITIONAL_ONLY)
        ]
        if not params:
            return []
        clicked = (rq.parameters or {}).get("_clickedRow")
        # a bulk-bar action (@button(for_grid)): a list[Row] parameter gets the rows selected in
        # ITS grid (Java's RunMethodActionRunner.createParameters → getSelectedRows(grid, type))
        grid = getattr(method, "__mateu_for_grid__", None)
        # Under `from __future__ import annotations` (or a quoted hint) the annotation is a STRING:
        # compared as it was, the request was never injected — the method got None.
        try:
            hints = typing.get_type_hints(method)
        except Exception:  # noqa: BLE001 - an unresolvable hint keeps the raw annotation
            hints = {}
        args: list[Any] = []
        for p in params:
            ann = hints.get(p.name, p.annotation)
            # The action request itself can be injected (the port's analogue of Java's
            # HttpRequest injection) — e.g. an undoable toast's undo action reads its
            # undoParameters from request.parameters.
            if (
                ann is RunActionRq
                or ann is ActionRequest
                or (ann is inspect.Parameter.empty and p.name == "request")
            ):
                args.append(rq)
            elif grid and typing.get_origin(ann) is list:
                row_args = typing.get_args(ann)
                row_type = row_args[0] if row_args and isinstance(row_args[0], type) else None
                args.append(rq.selected_rows(camel_case(grid), row_type if row_type not in (dict, None) else None))
            elif ann is FieldActionEvent:
                # a field's action is told the field, its value, the language and the origin
                args.append(field_actions.event_of(rq))
            elif isinstance(clicked, dict) and isinstance(ann, type) and ann is not str:
                row = ann()
                self.bind_state(row, clicked, record=True, by=getattr(method, "__self__", None))
                args.append(row)
            elif (
                clicked is None
                and isinstance(ann, type)
                and ann not in (str, int, float, bool)
                and (loose := _loose_row(rq.parameters or {}, ann))
            ):
                row = ann()
                self.bind_state(row, loose, record=True, by=getattr(method, "__self__", None))
                args.append(row)
            else:
                args.append(None)
        return args

    def _long_task(self, run, rq: RunActionRq | None, then=None) -> UIIncrement:
        """A LongTask an action returned: the first increment (the task, running) when an SSE
        endpoint is collecting the rest of the stream, else the whole task run to the end.

        ``then`` (a callable answering an increment) is what the stream leads to: it is called
        once the task is over — lazily, so it sees whatever the work set while it ran — and its
        answer streams last, unless the task reported an error (an error message, or a failure),
        which leaves the screen where it was (Java's streamed wizard completion)."""
        from .. import error_boundary, page_scope, progress

        identity = self.mapper.identity_provider() if self.mapper.identity_provider else None
        increments = progress.stream(
            run,
            identity,
            map_item=page_scope.later(lambda item: self.map_result(item, rq)),
            describe_error=lambda error: error_boundary.describe(
                error, rq.action_id if rq is not None else None
            ),
        )
        if then is not None:
            increments = progress.then(increments, page_scope.later(then))
        holder = progress.pending_streams.get()
        if holder is None:
            return progress.drain(increments)
        holder.append(increments)
        return next(increments)

    def map_result(self, result, rq: RunActionRq | None = None) -> UIIncrement:
        result = awaited(result)  # an ``async def`` handler's answer, on whichever path ran it
        from .. import page_scope

        page_scope.built(result)  # what the application's own code answered, from its page
        if result is None:
            return UIIncrement.of()
        # A Document is shown or downloaded: a DownloadFile command, the bytes inline when small,
        # a single-use URL under the mount when large or lazy (mirrors Java's CommandMapper).
        if isinstance(result, Document):
            request = current_request()
            return UIIncrement.of(commands=[UICommand(
                target_component_id=self.target(rq),
                type="DownloadFile",
                data=documents.to_file_download(result, request.base_url if request else None),
            )])
        # An overlay (drawer/dialog/confirmation) → an ADD fragment on the initiator, so it stacks on top of
        # the page instead of replacing it (mirrors Java's FragmentDataSerializer.isOverlay).
        if isinstance(result, (fluent.Drawer, fluent.Dialog, fluent.ConfirmDialog)):
            return UIIncrement.of(
                fragments=[
                    UIFragment(
                        target_component_id=self.target(rq),
                        component=self.mapper.map_component(result),
                        action="Add",
                    )
                ]
            )
        # An ActionPanel opens at once as an overlay too, bound to the clicked row when a row
        # action asked for it (mirrors Java's UIFragmentAssembler + ActionPanelMapper).
        if isinstance(result, fluent.ActionPanel):
            return UIIncrement.of(
                fragments=[
                    UIFragment(
                        target_component_id=self.target(rq),
                        component=opened_action_panel(
                            # one that an action opens is a layer, however it is declared
                            self.mapper.map_component(dataclasses.replace(result, inline=False)),
                            rq.action_id if rq is not None else None,
                            rq.parameters if rq is not None else None,
                        ),
                        action="Add",
                    )
                ]
            )
        if isinstance(result, Message):
            return UIIncrement.of(messages=[result.to_wire()])
        # A LongTask: its progress streams over the SSE endpoint (which collects the generator
        # through progress.pending_streams); the sync endpoint runs it to the end.
        from mateu_ui.uidl.progress import LongTaskRun

        if isinstance(result, LongTaskRun):
            return self._long_task(result, rq)
        # PageBanners: the same banners with an explicit replace / append mode (Java parity).
        if isinstance(result, PageBanners):
            inc = self.map_result(list(result.banners), rq) if result.banners else UIIncrement.of()
            return inc.model_copy(update={"append_banners": result.appending})
        # Action-returned page banner(s): PageBanner or a list of them → UIIncrement.banners.
        if isinstance(result, PageBanner) or (
            isinstance(result, list) and result and all(isinstance(b, PageBanner) for b in result)
        ):
            banners = result if isinstance(result, list) else [result]
            return UIIncrement.of(
                banners=[
                    BannerDto(
                        theme=b.theme.value,
                        title=b.title,
                        description=b.description,
                        has_icon=True,
                        has_close_button=b.closeable,
                        timeout_seconds=b.timeout_seconds,
                    )
                    for b in banners
                ]
            )
        # A route string → navigate; a UICommand (dispatchEvent / closeModal) → pass through.
        if isinstance(result, str) and result.startswith("/"):
            return UIIncrement.of(
                commands=[UICommand(target_component_id=self.target(rq), type="NavigateTo", data=result)]
            )
        # Any other text is a message (mirrors Java): it leaves the screen as it was.
        if isinstance(result, str):
            return self.map_result(Message(result), rq)
        if isinstance(result, UICommand):
            # Retarget the "ux_main" placeholder at the initiator (the frontend drops commands
            # whose target matches no component id).
            if result.target_component_id == "ux_main" and rq is not None:
                result = result.model_copy(update={"target_component_id": self.target(rq)})
            return UIIncrement.of(commands=[result])
        # A flow Step (coherence-plan #3) is behavior: lower it to its wire command. v0 verbs are
        # 1:1 with a UICommand, so a returned Step (or a list of Steps/commands) becomes commands.
        if isinstance(result, FlowStep):
            return self.map_result(returned_step(result).to_command(), rq)
        if isinstance(result, list) and result and all(isinstance(s, (FlowStep, UICommand)) for s in result):
            commands = []
            for s in result:
                cmd = returned_step(s).to_command() if isinstance(s, FlowStep) else s
                if cmd.target_component_id == "ux_main" and rq is not None:
                    cmd = cmd.model_copy(update={"target_component_id": self.target(rq)})
                commands.append(cmd)
            return UIIncrement.of(commands=commands)
        if isinstance(result, (list, tuple)) and result:
            # A mixed collection (a message + commands + an overlay...): each element maps on its
            # own and the increments merge in order (Java's FragmentListMapper + CommandMapper
            # over an action returning a Collection).
            merged = UIIncrement.of()
            for item in result:
                merged = _merge(merged, self.map_result(item, rq))
            return merged
        return UIIncrement.of()


def _merge(first: UIIncrement, second: UIIncrement) -> UIIncrement:
    """``first`` followed by ``second``: commands, messages, fragments and banners in order."""
    update: dict[str, Any] = {
        "commands": list(first.commands) + list(second.commands),
        "messages": list(first.messages) + list(second.messages),
        "fragments": list(first.fragments) + list(second.fragments),
        "banners": list(first.banners) + list(second.banners),
        "append_banners": first.append_banners or second.append_banners,
    }
    if first.app_state is None and second.app_state is not None:
        update["app_state"] = second.app_state
    if first.app_data is None and second.app_data is not None:
        update["app_data"] = second.app_data
    return first.model_copy(update=update)


def _loose_row(parameters: dict, row_type: type) -> dict:
    """The action's parameters that are columns of ``row_type`` (never the internal ones: a
    leading underscore, initiatorState)."""
    columns = {camel_case(f.name) for f in view_fields(row_type)}
    return {
        k: v
        for k, v in parameters.items()
        if not k.startswith("_") and k != "initiatorState" and k in columns
    }


def _nested_field(cls, field_id: str):
    """The field of ``cls`` an action path segment names (camelCase), or None."""
    return next((f for f in view_fields(cls) if camel_case(f.name) == field_id), None)


def _names_method(cls, method_id: str) -> bool:
    """Whether ``method_id`` (camelCase) names a method of ``cls``."""
    return any(
        camel_case(n) == method_id and callable(getattr(cls, n, None))
        for n in dir(cls)
        if not n.startswith("__")
    )



def _validated(fn) -> bool:
    """A ``@button`` / ``@toolbar`` is validated before it runs — except a bulk-bar button
    (``@button(for_grid)``, not also a ``@toolbar``): acting on a grid's selected rows is no
    submit of the form (Java's RunMethodActionRunner.isValidationRequired)."""
    if getattr(fn, "__mateu_toolbar__", None):
        return True
    return bool(getattr(fn, "__mateu_button__", None)) and not getattr(fn, "__mateu_for_grid__", None)


def _participates(f) -> bool:
    """Whether a field is marked ``Inline(participates_in_host_save=True)``."""
    from mateu_ui.uidl import Inline

    marker = f.marker(Inline)
    return marker is not None and bool(getattr(marker, "participates_in_host_save", False))


_ROW_ACTION_PREFIX = "action-on-row-"


def opened_action_panel(component, action_id: str | None, parameters: dict | None):
    """An ActionPanel an ACTION answered with: open at once (no trigger). Answered by a row action
    (``action-on-row-<method>`` with a ``_clickedRow``), each of its actions runs as a row action of
    that row: ``action-on-row-<actionId>`` with the row as ``_clickedRow`` besides the item's own
    parameters (mirrors Java's ``ActionPanelMapper.mapOpenedActionPanelToDto``)."""
    row = (
        parameters.get("_clickedRow")
        if action_id and action_id.startswith(_ROW_ACTION_PREFIX) and parameters
        else None
    )
    meta = component.metadata
    categories = meta.categories
    if row is not None:
        categories = [
            category.model_copy(
                update={
                    "actions": [
                        item
                        if not item.action_id
                        else item.model_copy(
                            update={
                                "action_id": item.action_id
                                if item.action_id.startswith(_ROW_ACTION_PREFIX)
                                else _ROW_ACTION_PREFIX + item.action_id,
                                "parameters": {**(item.parameters or {}), "_clickedRow": row},
                            }
                        )
                        for item in category.actions
                    ]
                }
            )
            for category in categories
        ]
    return component.model_copy(
        update={"metadata": meta.model_copy(update={"categories": categories, "overlay": True})}
    )
