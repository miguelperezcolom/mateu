// Select a team member to read their biography.
use mateu::prelude::*;
#[model]
#[derive(Default, Clone)]
pub struct Member { id: String, name: String, role: String }

#[ui("/master-detail", title = "Team")]
pub struct TeamPage {
    #[field(read_only, on_row_selected("pick", "ctrl+shift"))]
    team: Vec<Member>,
    #[field(read_only)] detail: String,
}

impl Default for TeamPage {
    fn default() -> Self {
        let member = |id: &str, name: &str, role: &str| Member {
            id: id.into(), name: name.into(), role: role.into()
        };
        Self { detail: String::new(), team: vec![
            member("1", "Ada Lovelace", "Analyst"),
            member("2", "Alan Turing", "Architect"),
            member("3", "Grace Hopper", "Compiler lead"),
            member("4", "Margaret Hamilton", "Flight software"),
            member("5", "Barbara Liskov", "Design"),
        ] }
    }
}

#[actions]
impl TeamPage {
    #[handler]
    fn pick(&mut self, rows: Selected<Member>) -> Effect {
        self.detail = match rows.0.first().map(|m| m.id.as_str()) {
            Some("1") => "Wrote the first published algorithm.",
            Some("2") => "Asked whether machines can think.",
            Some("3") => "Made code readable by people.",
            Some("4") => "Coined software engineering.",
            Some("5") => "Substitutability, by her name.",
            _ => "",
        }.into();
        Effect::Refresh
    }
}
