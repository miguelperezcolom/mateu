# Let the server apply the caller’s roles to the record and its actions.
from typing import Annotated
from mateu_ui.uidl import EyesOnly, Message, ReadOnlyUnless, button, disabled_unless, title, ui


@ui("permissions")
@title("Payroll record")
class PayrollRecord:
    employee: str = "Ada Lovelace"
    department: Annotated[str, ReadOnlyUnless(roles=("manager",))] = "Engineering"
    internal_notes: Annotated[str, EyesOnly(roles=("staff", "manager"))] = "Prefers async stand-ups"
    salary: Annotated[int, EyesOnly(roles=("manager",))] = 72000

    @button("Approve raise")
    @disabled_unless(roles=("manager",))
    def approve_raise(self):
        return Message("Raise approved for " + self.employee)
