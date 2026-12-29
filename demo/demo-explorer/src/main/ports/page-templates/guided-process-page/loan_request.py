# Supply the state and actions for guided-process-page in routes.yaml.
from datetime import date
from mateu_ui.uidl import Message, action


class LoanRequest:
    artwork: str | None = None
    borrower: str | None = None
    exhibition: str | None = None
    leaves: date | None = None
    returns: date | None = None
    insurance_value: float | None = None
    courier: str | None = None

    @action
    def send(self):
        return Message(f"Loan of “{self.artwork}” to {self.borrower} requested")
