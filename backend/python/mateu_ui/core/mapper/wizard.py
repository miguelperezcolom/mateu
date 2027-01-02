"""Wizards: steps, progress styles, navigation buttons (Java's Wizard orchestrator)."""

from __future__ import annotations

from enum import Enum
from typing import Any

from mateu_ui.dtos import (
    AccordionLayoutMetadata,
    AccordionPanelMetadata,
    Action,
    ButtonMetadata,
    CardMetadata,
    ClientSideComponent,
    DivMetadata,
    HorizontalLayoutMetadata,
    PageMetadata,
    ProgressBarMetadata,
    ProgressStepsMetadata,
    ServerSideComponent,
    StepRecord,
    TextMetadata,
    VerticalLayoutMetadata,
)
from mateu_ui.uidl import Draftable, Label, Step
from mateu_ui.uidl.components import Component
from mateu_ui.uidl.suppliers import SubtitleSupplier

from .. import form_columns_inference, held_values, labels_aside_inference, nested_forms
from ..action_guard import resolve_action
from ..titles import record_title
from .decorations import triggered_action_ids
from ..naming import (
    camel_case,
    humanize,
)
from ..page_type_inference import page_type_of
from ..reflection import methods_with
from ..reflection import view_fields
from ..reflection import class_flag
from ..registry import type_name
from ..validation import client_validations
from ._base import MixinBase
from ._common import (
    ROW_CLASS,
    _id,
    _field_value,
    _row_cell,
    returns_long_task_run,
    with_action_options,
)



def completion_method(cls) -> "tuple[str, str] | None":
    """``(method name, button label)`` of the wizard's ``@wizard_completion_action``, or None."""
    for name, fn in methods_with(cls, "__mateu_wizard_completion__"):
        return name, getattr(fn, "__mateu_wizard_completion__")
    return None


def completion_available_from(cls) -> int | None:
    """The step (1-based) from which the ``@wizard_completion_action`` is offered EARLY, beside
    Next (its ``available_from_step``), or None (only on the penultimate step)."""
    for _name, fn in methods_with(cls, "__mateu_wizard_completion__"):
        value = getattr(fn, "__mateu_wizard_completion_from__", None)
        return value if isinstance(value, int) and not isinstance(value, bool) else None
    return None


def last_regular_step(cls, total: int) -> int:
    """The last step that is not the read-only result screen."""
    # (the only step of a wizard is no result: nothing was done before it)
    return total - 1 if completion_method(cls) is not None and total > 1 else total


def step_applies(cls, instance, step: int, total: int) -> bool:
    """Whether ``step`` applies (Java's ``Wizard.stepApplies``): the result step always does."""
    if step > last_regular_step(cls, total):
        return True
    applies = getattr(instance, "step_applies", None)
    return True if instance is None or applies is None else bool(applies(step))


def applicable_steps(cls, instance, total: int) -> list[int]:
    """The regular (non-result) steps that apply, in order."""
    return [i for i in range(1, last_regular_step(cls, total) + 1)
            if step_applies(cls, instance, i, total)]


def next_applicable(cls, instance, current: int, total: int) -> int | None:
    """The next regular step that applies after ``current``, or None."""
    return next((i for i in applicable_steps(cls, instance, total) if i > current), None)


def previous_applicable(cls, instance, current: int, total: int) -> int | None:
    """The previous step that applies before ``current``, or None."""
    return next((i for i in reversed(applicable_steps(cls, instance, total)) if i < current), None)


def completing_step(cls, instance, total: int) -> int:
    """The step that runs the completion action: the penultimate one — or, when it does not
    apply, the last regular step that does (Java's WizardButtonBuilder)."""
    steps = applicable_steps(cls, instance, total)
    return steps[-1] if steps else last_regular_step(cls, total)


def completion_streams(cls, name: str) -> bool:
    """Whether the ``@wizard_completion_action`` method answers a ``LongTaskRun`` (its declared
    return type): its progress streams, so the client must call it over SSE (Java advertises a
    completion returning a Flux with ``sse``)."""
    return returns_long_task_run(getattr(cls, name, None))


def completion_action(cls, name: str) -> Action:
    """The advertised completion action: validated like Next, over SSE when it streams (its
    return type, or an ``@action_options(sse=True)``), with its ``@action_options`` knobs."""
    action = with_action_options(Action(id=camel_case(name), validation_required=True), cls, camel_case(name))
    return action.model_copy(update={"sse": True}) if completion_streams(cls, name) else action


def completion_offered_early(cls, current: int, total: int, instance=None) -> bool:
    """Whether the completion action is offered beside Next on step ``current`` (from its
    ``available_from_step`` on, while a regular next step still exists)."""
    if completion_method(cls) is None:
        return False
    start = completion_available_from(cls)
    return start is not None and start <= current < completing_step(cls, instance, total)


def has_next_step(cls, current: int, total: int, instance=None) -> bool:
    """Whether Next/Skip lead to another (non-result) step from ``current``."""
    return next_applicable(cls, instance, current, total) is not None


def answer_text(value) -> str | None:
    """A recap value as Java's ``String.valueOf`` writes it: booleans in lower case, enums by
    name, whole floats with ".0"; None for no value."""
    if value is None:
        return None
    if isinstance(value, bool):
        return "true" if value else "false"
    if isinstance(value, Enum):
        return value.name
    return str(value)


class WizardMapperMixin(MixinBase):
    def step_button_ids(self, instance, fields) -> list[str]:
        """The actions of the buttons a step draws as its fields, of those the caller may see."""
        ids: list[str] = []
        for f in fields:
            value = getattr(instance, f.name, None)
            if isinstance(value, Component) and self._permitted(f):
                ids.extend(self.collect_action_ids(value))
        return list(dict.fromkeys(ids))

    def _wizard_extras(self, cls, instance, current: int, total: int) -> list:
        display = instance.display()
        out = []
        if (
            has_next_step(cls, current, total, instance)
            and instance.step_skippable(current)
            and display.skip.shown()
        ):
            out.append(self.client(
                ButtonMetadata(label=self.T("Skip"), action_id="skip", button_style="tertiary",
                               disabled=not display.skip.enabled()),
                "skip", [],
            ))
        if isinstance(instance, Draftable):
            if display.save_draft.shown():
                out.append(self.client(
                    ButtonMetadata(label=self.T("Save"), action_id="saveDraft",
                                   disabled=not display.save_draft.enabled()),
                    "saveDraft", [],
                ))
            if display.save_and_close.shown():
                out.append(self.client(
                    ButtonMetadata(label=self.T("Save and close"), action_id="saveAndClose",
                                   disabled=not display.save_and_close.enabled()),
                    "saveAndClose", [],
                ))
        if completion_offered_early(cls, current, total, instance):
            name, label = completion_method(cls)  # type: ignore[misc]
            out.append(self.client(
                ButtonMetadata(label=self.T(label), action_id=camel_case(name)), None, [],
            ))
        return out

    def _accordion_body(self, cls, instance, step_fields, total: int, current: int,
                        current_fields: list, step_title) -> ClientSideComponent:
        """wizard_layout("accordion"): one panel per step that applies (the result step
        included) — the current one open and editable, completed ones collapsed and read-only,
        upcoming ones disabled and empty so their blank fields do not pollute the state (Java's
        Wizard.accordionBody)."""
        panels = []
        for i in range(1, total + 1):
            if not step_applies(cls, instance, i, total):
                continue
            upcoming = i > current
            declared = [f for f, s in step_fields if s == i]
            form = []
            if not upcoming:
                max_columns = form_columns_inference.form_columns(cls, declared)
                mapped = current_fields if i == current else [
                    self.map_field(f, instance, read_only=True) for f in declared
                ]
                form = [self.section_card(
                    None, mapped,
                    labels_aside=labels_aside_inference.labels_aside(declared, max_columns, cls),
                    max_columns=max_columns,
                )]
            panels.append(ClientSideComponent(
                metadata=AccordionPanelMetadata(
                    label=step_title(i) or f"Step {i}", active=i == current, disabled=upcoming,
                ),
                children=[ClientSideComponent(
                    metadata=DivMetadata(), children=form, style="width: 100%;",
                )],
            ))
        return ClientSideComponent(
            metadata=AccordionLayoutMetadata(), children=panels, style="width: 100%;",
        )

    def _previous_answers(self, cls, instance, step_fields, total: int, current: int,
                          step_title) -> ClientSideComponent | None:
        """wizard_layout("accumulative"): one compact card recapping every completed step that
        applies as "label: value" lines under the step's title — only the values the user filled
        in; None when there is nothing to recap yet (Java's Wizard.previousAnswersCard)."""
        lines: list = [ClientSideComponent(
            metadata=TextMetadata(text=self.T("Previous answers"), container="h4"),
            style="margin: 0 0 0.25rem 0;",
        )]
        found = False
        for i in range(1, current):
            if not step_applies(cls, instance, i, total):
                continue
            answers = []
            for f, s in step_fields:
                # one the caller may not read was not among what they answered
                if s != i or not self._permitted(f):
                    continue
                text = held_values.said(self, getattr(instance, f.name, None), answer_text)
                if text is None or not text.strip():
                    continue
                label = self.T(f.marker(Label).value if f.has(Label) else humanize(f.name))
                answers.append((label, text))
            if not answers:
                continue
            found = True
            lines.append(ClientSideComponent(
                metadata=TextMetadata(text=step_title(i) or f"Step {i}", container="h5"),
                style=(
                    "margin: 0.5rem 0 0.15rem 0; color: var(--lumo-secondary-text-color);"
                    " font-size: var(--lumo-font-size-s);"
                ),
            ))
            for label, text in answers:
                lines.append(ClientSideComponent(
                    metadata=HorizontalLayoutMetadata(spacing=False),
                    children=[
                        ClientSideComponent(
                            metadata=TextMetadata(text=label + ":", container="span"),
                            style="font-weight: 600; min-width: 8rem;"
                                  " color: var(--lumo-secondary-text-color);",
                        ),
                        ClientSideComponent(metadata=TextMetadata(text=text, container="span")),
                    ],
                    style="gap: 0.5rem; align-items: baseline;",
                ))
        if not found:
            return None
        return ClientSideComponent(
            metadata=CardMetadata(content=ClientSideComponent(
                metadata=VerticalLayoutMetadata(), children=lines, style="gap: 0;",
            )),
            style="width: 100%;",
        )

    # ── Wizard ─────────────────────────────────────────────────────────────────
    def map_wizard(self, cls, instance, route: str, step: int) -> ServerSideComponent:
        step_fields = [(f, (f.marker(Step).step if f.has(Step) else 1)) for f in view_fields(cls)]
        total = max((s for _, s in step_fields), default=1)
        total = max(total, 1)
        current = min(max(step, 1), total)
        # A @wizard_completion_action wizard: the last step is the read-only RESULT screen, the
        # penultimate one runs the completion (Java's WizardButtonBuilder / result step).
        completion = completion_method(cls)
        result_step = completion is not None and current == total and total > 1
        fields = [
            self.map_field(f, instance, read_only=result_step) for f, s in step_fields if s == current
        ]

        # a TitleSupplier wins over @title, and the words go through the Translator (as on any page)
        title = self.T(record_title(cls, instance))
        # The wizard's heading, progress, step form and buttons are laid out exactly as Java's
        # Wizard.component() (pinned by the conformance corpus, case "wizard").
        title_text = ClientSideComponent(
            metadata=TextMetadata(text=title, container="h2"), style="margin: 0;"
        )

        def step_title(i: int) -> str | None:
            return instance.step_title(i) if hasattr(instance, "step_title") else None

        # The progress shows the steps of the process; the result screen is none of them (Java's
        # Wizard.stepItems): with a completion, the last step is left out, every bullet is done
        # on it, and its title travels as result_title — a renderer that shows the finished
        # process as one more screen names it instead of inventing one.
        has_result = completion is not None and total > 1
        # Branching (step_applies): the progress shows only the steps that apply.
        shown_steps = [i for i in range(1, (total - 1 if has_result else total) + 1)
                       if step_applies(cls, instance, i, total)]
        plain_total = len(shown_steps)
        position = shown_steps.index(current) if current in shown_steps else len(
            [i for i in shown_steps if i < current])
        result_title = (step_title(total) or f"Step {total}") if has_result else None

        def bullet_status(i: int) -> str:
            if result_step or i < current:
                return "done"
            return "current" if i == current else "upcoming"
        # wizard_progress("steps"): connected step bullets instead of the progress bar
        # (mirrors Java's @WizardProgress(WizardProgressStyle.STEPS)).
        if getattr(cls, "__mateu_wizard_progress__", "bar") == "steps":
            progress = self.client(
                ProgressStepsMetadata(
                    steps=[
                        StepRecord(
                            id=f"step-{i}",
                            title=step_title(i) or f"Step {i}",
                            status=bullet_status(i),
                        )
                        for i in shown_steps
                    ],
                    result_title=result_title,
                ),
                "fieldId",
                [],
            ).model_copy(update={"style": "width: 100%;"})
        else:
            # Java's ProgressBar: value = the current step (1 on the first one), max = the steps its
            # text counts, full on the result step; "Step 1 of 3 · Guest" as its text (on the result
            # step, its title alone).
            bar_text = step_title(current)
            if not (result_step and has_result):
                where = (self.T("Step {0} of {1}").replace("{0}", str(position + 1))
                         .replace("{1}", str(plain_total)))
                bar_text = f"{where} · {bar_text}" if bar_text and bar_text.strip() else where
            progress = ClientSideComponent(
                metadata=ProgressBarMetadata(
                    value=plain_total if result_step else position + 1,
                    max=plain_total,
                    text=bar_text,
                ),
                style="width: 100%;",
            )
        # The current step's form: the regular section card of a form (Java's stepForm), under a
        # spacer Div.
        current_fields = [f for f, s in step_fields if s == current]
        # each step is its own form: its column count is inferred from the STEP's fields
        max_columns = form_columns_inference.form_columns(cls, current_fields)
        card = ClientSideComponent(
            metadata=DivMetadata(),
            children=[self.section_card(
                None, fields, labels_aside=labels_aside_inference.labels_aside(
                    current_fields, max_columns, cls),
                max_columns=max_columns,
            )],
            style="width: 100%; margin-top: 1rem;",
        )
        # wizard_layout: the step body — the current step alone (default), under a read-only recap
        # of the completed steps ("accumulative") or as one accordion panel per step
        # ("accordion"), mirroring Java's Wizard.component(). Every step's fields live on the
        # wizard itself, so the flattened-state collision Java guards against cannot happen here.
        mode = getattr(cls, "__mateu_wizard_layout__", "steps")
        if mode == "accordion":
            body = [self._accordion_body(cls, instance, step_fields, total, current, fields, step_title)]
        elif mode == "accumulative":
            recap = self._previous_answers(cls, instance, step_fields, total, current, step_title)
            body = [card] if recap is None else [recap, card]
        else:
            body = [card]
        # no Back on the first step: there is nowhere to go back to (Java's WizardButtonBuilder)
        # every wizard button is colour "normal" on the wire, like Java's (ButtonMapper's default)
        # @wizard_labels(back, next): the wizard's own words for its built-in buttons (Java's
        # @WizardLabels → Wizard.backLabel / nextLabel); "Back" / "Next" otherwise
        back_word, next_word = getattr(cls, "__mateu_wizard_labels__", ("", ""))
        back = (
            self.client(
                ButtonMetadata(label=self.T(back_word or "Back"), action_id="back", color="normal"),
                None,
                [],
            )
            if previous_applicable(cls, instance, current, total) is not None else None
        )
        if completion is not None and current == completing_step(cls, instance, total):
            name, label = completion
            nxt = self.client(
                ButtonMetadata(
                    label=self.T(label), action_id=camel_case(name), button_style="primary",
                    color="normal",
                ),
                None,
                [],
            )
        else:
            nxt = self.client(
                ButtonMetadata(
                    label=(
                        self.T(next_word or "Next")
                        if has_next_step(cls, current, total, instance) else "Finish"
                    ),
                    action_id="next",
                    button_style="primary", color="normal",
                ),
                None,
                [],
            )
        # The Redwood guided-process affordances, between Back and the way forward (Java's
        # WizardButtonBuilder order): Skip on a skippable step, Save / Save and close on a
        # Draftable wizard, the completion action offered early — each honouring display().
        extras = [] if result_step else self._wizard_extras(cls, instance, current, total)
        # the result step has no navigation at all
        bar = ClientSideComponent(
            metadata=HorizontalLayoutMetadata(justification="END"),
            id=None,
            children=[] if result_step else [b for b in (back, *extras, nxt) if b is not None],
            # the same distance the step's form keeps from the progress above it
            style="margin-top: 1rem;",
        )
        if getattr(cls, "__mateu_wizard_progress__", "bar") == "rail":
            # wizard_progress("rail"): the Redwood Guided Process rail — the step form on the
            # left, a sticky right band with a big current|total counter over the vertical step
            # list (mirrors Java's WizardProgressStyle.RAIL).
            counter = ClientSideComponent(
                metadata=TextMetadata(
                    text=f"{plain_total if result_step else position + 1} | {plain_total}"
                ),
                style="font-size: 2rem; font-weight: 300; margin: 0 0 1rem; letter-spacing: .1em;",
            )
            rail_steps = ClientSideComponent(
                metadata=ProgressStepsMetadata(
                    steps=[
                        StepRecord(
                            id=f"step-{i}",
                            title=f"Step {i}",
                            status=bullet_status(i),
                        )
                        for i in shown_steps
                    ],
                    vertical=True,
                    result_title=result_title,
                ),
                id="fieldId",
            )
            rail = ClientSideComponent(
                metadata=VerticalLayoutMetadata(),
                children=[counter, rail_steps],
                style=(
                    "flex: 0 0 15rem; align-self: flex-start; position: sticky; top: 1rem;"
                    " border-left: 1px solid var(--lumo-contrast-10pct, rgba(0,0,0,.08));"
                    " padding-left: 1.5rem;"
                ),
            )
            main = ClientSideComponent(
                metadata=VerticalLayoutMetadata(),
                children=[ClientSideComponent(
                    metadata=VerticalLayoutMetadata(), children=[title_text, *body, bar],
                    style="width: 100%",
                )],
                style="flex: 1; min-width: 0;",
            )
            layout = ClientSideComponent(
                metadata=HorizontalLayoutMetadata(),
                children=[main, rail],
                style="align-items: flex-start; gap: 2rem; width: 100%;",
            )
        else:
            layout = ClientSideComponent(
                metadata=VerticalLayoutMetadata(), children=[title_text, progress, *body, bar],
                style="width: 100%",
            )

        # the wizard's own page bars and header pieces, as any page's; its h2 already names it
        toolbar, buttons, bar_actions, _ = self.page_bars(cls, instance)
        header = PageMetadata(
            toolbar=toolbar,
            buttons=buttons,
            subtitle=self._opt_t(
                instance.subtitle() if isinstance(instance, SubtitleSupplier)
                else class_flag(cls, "__mateu_subtitle__", None)
            ),
            banners=self.banners(cls, instance),
            badges=self.badges(cls, instance),
            kpis=self.kpis(cls, instance),
        )
        if (header.toolbar or header.buttons or header.subtitle is not None or header.banners
                or header.badges or header.kpis):
            layout = ClientSideComponent(metadata=header, children=[layout])

        initial: dict[str, Any] = {"__step": current}
        for f, _ in step_fields:
            # a component a step draws (a button) is no state of it
            if isinstance(getattr(instance, f.name, None), Component):
                continue
            # a field hidden from the caller (EyesOnly / Audience) does not leak its value into the
            # wizard's state either — the rule a form's state follows (GA review 2, .NET D4, the
            # same gap here); a row cell or a nested value it may not read neither
            if not self._permitted(f):
                continue
            # Grid (list-of-rows) fields ride as row dicts and scalars keep their JSON type
            # (numbers/booleans as-is, dates ISO, enums by name — the grid-cell convention), so
            # every step field round-trips through the componentState (Java parity: the wizard
            # state is typed, not stringified).
            row_type = self.grid_row_type(f)
            if row_type is not None:
                initial[camel_case(f.name)] = self.grid_rows(f, row_type, instance)
                initial[camel_case(f.name) + ROW_CLASS] = type_name(row_type)
            else:
                value = getattr(instance, f.name, None)
                initial[camel_case(f.name)] = (
                    nested_forms.FormState(self.form_initial_data(type(value), value), type(value))
                    if value is not None and nested_forms.is_nested_form_field(f) else
                    self.readable(value, hint=f.type) if isinstance(value, (list, tuple, set, frozenset, dict))
                    or nested_forms.is_nested_form_type(type(value)) else _field_value(value)
                )
        # what the class declares: its triggers (and what they run), its bars' buttons, and the rules
        # of the step on screen, whose fields are the wizard's
        triggers, emits = self.events_of(cls)
        declared = list(dict.fromkeys(
            triggered_action_ids(cls)
            + [t.action_id for t in triggers if isinstance(getattr(t, "action_id", None), str) and t.action_id]
            + self.step_button_ids(instance, current_fields)
        ))
        known = {"next", "back", "skip", "saveDraft", "saveAndClose", *(a.id for a in bar_actions)}
        extra_actions = [
            with_action_options(Action(id=aid, validation_required=False), cls, aid)
            for aid in declared
            if aid not in known
            and (aid in self.step_button_ids(instance, current_fields)
                 or resolve_action(cls, aid, lambda: set(declared)) is not None)
        ]
        return ServerSideComponent(
            id=_id(), server_side_type=type_name(cls), route=route, children=[layout],
            emits=emits,
            rules=self.map_rules(cls, instance, fields=current_fields),
            # a wizard is a component tree in Java: the tree envelope's default container style
            style="max-width:900px;margin: auto;",
            initial_data=initial,
            # the current step's field actions (a grid's row editing, lookups…): the renderer only
            # sends what the component advertises
            actions=[
                # Next validates the step on the client first (Java's Wizard.actions)
                *([] if result_step else [Action(id="next", validation_required=True)]),
                *(
                    [completion_action(cls, completion[0])]
                    if completion is not None
                    and (
                        current == completing_step(cls, instance, total)
                        or completion_offered_early(cls, current, total, instance)
                    )
                    else []
                ),
                # skipping and saving a draft deliberately leave the step incomplete: no client
                # validation (Java's Wizard.actions)
                *([] if result_step else [Action(id="skip", validation_required=False)]),
                *(
                    [
                        Action(id="saveDraft", validation_required=False),
                        Action(id="saveAndClose", validation_required=False),
                    ]
                    if isinstance(instance, Draftable) and not result_step
                    else []
                ),
                # Back leaves the step as it is: no validation. Java advertises a catch-all that
                # claims it; unadvertised, Back did nothing in the web client.
                *([] if result_step else [Action(id="back", validation_required=False)]),
                *self.nested_lookup_actions(cls, instance, [f for f, s in step_fields if s == current]),
                *self.field_actions(cls, [f for f, s in step_fields if s == current]),
                *bar_actions,
                *extra_actions,
            ],
            triggers=triggers,
            page_width=getattr(cls, "__mateu_page_width__", None),
            page_type=page_type_of(cls),
            # only the CURRENT step's constraints: the others are not on screen (Java's
            # WizardStepInspector)
            validations=client_validations(
                self, cls, instance, fields=[f for f, s in step_fields if s == current]
            ),
        )
