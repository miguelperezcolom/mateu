# Select a team member to read their biography.
from dataclasses import dataclass
from typing import Annotated
from mateu_ui.uidl import OnRowSelected, ReadOnly, title, ui


@dataclass
class Member:
    id: str
    name: str
    role: str


BIOS = {
    "1": "Wrote the first published algorithm.",
    "2": "Asked whether machines can think.",
    "3": "Made code readable by people.",
    "4": "Coined software engineering.",
    "5": "Substitutability, by her name.",
}


@ui("master-detail")
@title("Team")
class TeamPage:
    team: Annotated[list[Member], ReadOnly(), OnRowSelected("pick", shortcut="ctrl+shift")] = [
        Member("1", "Ada Lovelace", "Analyst"),
        Member("2", "Alan Turing", "Architect"),
        Member("3", "Grace Hopper", "Compiler lead"),
        Member("4", "Margaret Hamilton", "Flight software"),
        Member("5", "Barbara Liskov", "Design"),
    ]
    detail: Annotated[str, ReadOnly()] = ""

    def pick(self, row: Member):
        self.detail = BIOS.get(row.id, "")
        return self
