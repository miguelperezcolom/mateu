// Select a team member to read their biography.
import { action, type ActionRequest, listOf, onRowSelected, readOnly, title, ui } from "@mateu-io/server";

class Member {
  id = "";
  name = "";
  role = "";
}

const bios: Record<string, string> = {
  "1": "Wrote the first published algorithm.",
  "2": "Asked whether machines can think.",
  "3": "Made code readable by people.",
  "4": "Coined software engineering.",
  "5": "Substitutability, by her name.",
};

@ui("master-detail")
@title("Team")
export class TeamPage {
  @listOf(Member) @readOnly() @onRowSelected("pick", "ctrl+shift")
  team = [
    { id: "1", name: "Ada Lovelace", role: "Analyst" },
    { id: "2", name: "Alan Turing", role: "Architect" },
    { id: "3", name: "Grace Hopper", role: "Compiler lead" },
    { id: "4", name: "Margaret Hamilton", role: "Flight software" },
    { id: "5", name: "Barbara Liskov", role: "Design" },
  ];
  @readOnly() detail = "";

  @action()
  pick(request: ActionRequest) {
    const row = request.selectedRows?.[0] as Member | undefined;
    this.detail = row ? bios[row.id] ?? "" : "";
    return this;
  }
}
