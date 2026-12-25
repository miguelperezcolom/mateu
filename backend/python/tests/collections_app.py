"""An application's module whose name only starts like one of Python's own."""

from __future__ import annotations

from typing import Annotated

from mateu_ui.uidl import Crud, EyesOnly, Message, ReadOnlyUnless, button, ui

GOT: list = []


class Pay:
    comment: str = "c"
    secret: Annotated[str, EyesOnly(roles=["boss"])] = "HUSH"
    rate: Annotated[str, ReadOnlyUnless(roles=["boss"])] = "server"


@ui("collections-page")
class CollectionsPage:
    pay: Pay = None  # type: ignore[assignment]

    def __init__(self):
        self.pay = Pay()

    @button
    def store(self):
        GOT.append((self.pay.comment, self.pay.secret, self.pay.rate))
        return Message("stored")


class Employee:
    id: str = ""
    pay: Pay = None  # type: ignore[assignment]

    def __init__(self, id: str = ""):
        self.id, self.pay = id, Pay()


@ui("collections-staff")
class CollectionsStaff(Crud[Employee]):
    def fetch(self, search):
        return [Employee("7")]

    def get(self, id):
        return Employee("7") if str(id) == "7" else None

    def save(self, entity):
        GOT.append((entity.pay.comment, entity.pay.secret, entity.pay.rate))
