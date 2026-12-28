//! The Rust twin (mateu crate): the board is the page's component; where each card lives is a
//! field (the page's state), and a move runs the method named by `move_action_id`.
use mateu::prelude::*;
use mateu::wire::{KanbanCardDto, KanbanColumnDto, KanbanDto};

const TASKS: [(&str, &str, &str, &str); 5] = [
    ("t1", "Reframe", "The Starry Night", "high"),
    ("t2", "Clean varnish", "Girl with a Pearl Earring", "normal"),
    ("t3", "Condition report", "The Night Watch", "normal"),
    ("t4", "Humidity check", "Water Lilies", "low"),
    ("t5", "Photograph", "The Kiss", "normal"),
];

// card id → column id: a component page keeps its plain (text, number, boolean) fields only
#[ui("/conservation-board", title = "Conservation board")]
pub struct ConservationBoard {
    t1: String,
    t2: String,
    t3: String,
    t4: String,
    t5: String,
}

impl Default for ConservationBoard {
    fn default() -> Self {
        let at = String::from;
        Self { t1: at("todo"), t2: at("todo"), t3: at("doing"), t4: at("done"), t5: at("doing") }
    }
}

impl Page for ConservationBoard {
    fn component(&self) -> Option<Component> {
        let columns = vec![self.column("todo", "To do", "#64748b"), self.column("doing", "In progress", "#2563eb"), self.column("done", "Done", "#16a34a")];
        Some(KanbanDto::new().move_action_id("moveTask").columns(columns).into())
    }
}

impl ConservationBoard {
    fn place(&mut self, card: &str) -> Option<&mut String> {
        match card {
            "t1" => Some(&mut self.t1),
            "t2" => Some(&mut self.t2),
            "t3" => Some(&mut self.t3),
            "t4" => Some(&mut self.t4),
            "t5" => Some(&mut self.t5),
            _ => None,
        }
    }

    fn column(&self, id: &str, title: &str, color: &str) -> KanbanColumnDto {
        let at = [&self.t1, &self.t2, &self.t3, &self.t4, &self.t5];
        let here = TASKS.iter().zip(at).filter(|(_, at)| *at == id).map(|(t, _)| t);
        let cards = here.map(|&(card, name, artwork, priority)| {
            let out = KanbanCardDto::new().id(card).title(name).description(artwork).badge(priority).action_id("openTask");
            if priority == "high" { out.color("#dc2626") } else { out }
        });
        KanbanColumnDto::new().id(id).title(title).color(color).cards(cards.collect::<Vec<_>>())
    }
}

fn title_of(id: &str) -> &str {
    TASKS.iter().find(|t| t.0 == id).map_or(id, |t| t.1)
}

#[actions]
impl ConservationBoard {
    #[action]
    fn move_task(&mut self, parameters: Parameters) -> Vec<Effect> {
        let text = |name: &str| parameters.0.get(name).and_then(|v| v.as_str()).unwrap_or_default().to_string();
        let (card, to) = (text("_cardId"), text("_toColumnId"));
        let said = format!("{} → {to}", title_of(&card));
        if let Some(place) = self.place(&card) {
            *place = to;
        }
        vec![Effect::Refresh, Message::success(said).into()]
    }
    #[action]
    fn open_task(&self, parameters: Parameters) -> Message {
        let card = parameters.0.get("_clickedCard").and_then(|c| c["id"].as_str()).unwrap_or_default();
        Message::new(format!("Opened {}", title_of(card)))
    }
}
