"""A confirmation that an action answers with opens over the page, like a dialog."""

from mateu_ui.core import MateuRegistry, RunActionRq, SyncHandler
from mateu_ui.uidl import button, ui
from mateu_ui.uidl.components import ConfirmDialog


@ui("draft-to-discard")
class Draft:
    @button("Discard")
    def discard(self):
        return ConfirmDialog(header="Discard it?", confirm_action_id="discarded")


def test_a_returned_confirmation_is_added_on_the_page_that_asked_for_it():
    answer = SyncHandler(MateuRegistry([Draft])).handle(
        RunActionRq(
            action_id="discard",
            route="draft-to-discard",
            server_side_type=f"{Draft.__module__}.{Draft.__qualname__}",
            initiator_component_id="c1",
        )
    )
    (fragment,) = answer.fragments
    assert (fragment.target_component_id, fragment.action) == ("c1", "Add")
    assert fragment.component.metadata.type == "ConfirmDialog"
    assert fragment.component.metadata.opened_condition == "true"
