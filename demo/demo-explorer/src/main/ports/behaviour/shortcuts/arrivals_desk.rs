// Pick an arrival and use Ctrl+Alt+C to check in the selected guest.
use mateu::prelude::*;

#[model]
#[derive(Default, Clone)]
pub struct Arrival { guest: String, room: String }

#[ui("/arrivals", title = "Arrivals")]
pub struct ArrivalsDesk {
    #[field(read_only)] selected: String,
    #[field(read_only, on_row_selected("pick", "ctrl+shift"))]
    arrivals: Vec<Arrival>,
}

impl Default for ArrivalsDesk {
    fn default() -> Self {
        let guest = |name: &str, room: &str| Arrival { guest: name.into(), room: room.into() };
        Self {
            selected: "none".into(),
            arrivals: vec![guest("Ada Lovelace", "214"), guest("Alan Turing", "118"), guest("Grace Hopper", "305")],
        }
    }
}

#[actions]
impl ArrivalsDesk {
    #[button("Check in")]
    #[action]
    #[shortcut("ctrl+alt+c")]
    fn check_in(&self) -> Message { Message::new(format!("Checked in {}", self.selected)) }

    #[handler]
    fn pick(&mut self, rows: Selected<Arrival>) {
        if let Some(row) = rows.0.first() { self.selected.clone_from(&row.guest); }
    }
}
