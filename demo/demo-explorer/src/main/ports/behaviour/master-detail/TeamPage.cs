// Select a team member to read their biography.
using Mateu.Uidl;

public record Member(string Id, string Name, string Role);

[UI("master-detail"), Title("Team")]
public class TeamPage
{
    [ReadOnly, OnRowSelected("pick", Shortcut = "ctrl+shift")]
    public List<Member> Team { get; set; } =
    [
        new("1", "Ada Lovelace", "Analyst"),
        new("2", "Alan Turing", "Architect"),
        new("3", "Grace Hopper", "Compiler lead"),
        new("4", "Margaret Hamilton", "Flight software"),
        new("5", "Barbara Liskov", "Design"),
    ];

    [ReadOnly] public string Detail { get; set; } = "";

    public TeamPage Pick(Member row)
    {
        Detail = row.Id switch
        {
            "1" => "Wrote the first published algorithm.",
            "2" => "Asked whether machines can think.",
            "3" => "Made code readable by people.",
            "4" => "Coined software engineering.",
            "5" => "Substitutability, by her name.",
            _ => ""
        };
        return this;
    }
}
