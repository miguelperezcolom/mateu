"""An action's ``modal_title`` (Java's ``@Action(modalTitle)``) travels as ``modalTitle``, from the decorator
and from a YAML definition's ``actions:`` entry; unset or blank, it is not sent."""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from mateu_ui.core import MateuRegistry, RunActionRq, SyncHandler  # noqa: E402
from mateu_ui.core.yaml_spec_loader import declared_actions_of  # noqa: E402
from mateu_ui.uidl import Message, action_options, button, title, ui  # noqa: E402


@ui("modal-title")
@title("Modal title")
class ModalTitlePage:
    name: str = "Ada"

    @button()
    @action_options(confirmation_required=True, modal_title="  Cancel the booking?  ")
    def cancel(self):
        return Message("Cancelled")

    @button()
    @action_options(confirmation_required=True, modal_title="   ")
    def blank(self):
        return Message("Blank")


def test_the_decorator_sends_it():
    increment = SyncHandler(MateuRegistry(sys.modules[__name__])).handle(
        RunActionRq(route="modal-title", serverSideType=f"{__name__}.ModalTitlePage"))
    actions = {a.id: a for a in increment.fragments[0].component.actions}
    assert actions["cancel"].modal_title == "Cancel the booking?"
    assert actions["blank"].modal_title is None


def test_a_yaml_action_reads_it():
    declared = declared_actions_of({"actions": [{"id": "cancel", "modalTitle": " Cancel? "}, {"id": "plain"}]})
    assert [a.dto.modal_title for a in declared] == ["Cancel?", None]
