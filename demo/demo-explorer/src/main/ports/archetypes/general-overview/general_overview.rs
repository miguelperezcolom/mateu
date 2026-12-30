// Choose a museum to see its figures and recent news.
use mateu::prelude::*;

const MUSEUMS: [(&str, &str, &str, &str, &str, &str); 3] = [
    ("The Met", "New York", "Open", "1820", "26,400", "New wing for arms and armour\nMonet loan returned from SMK"),
    ("SMK", "Copenhagen", "Open", "640", "9,800", "Water Lilies on loan until January"),
    ("Cleveland Museum of Art", "Cleveland", "Partly closed", "910", "12,010",
        "Gallery 6 closed for installation\nOpen access images updated"),
];

#[ui("/general-overview")]
#[derive(Default)]
pub struct MuseumOverview { selected: i64 }

impl Page for MuseumOverview {
    fn component(&self) -> Option<Component> {
        let (name, city, status, works, visitors, news) = MUSEUMS.get(self.selected as usize)?;
        let header = wire::EntityHeaderDto::new().title(*name).subtitle(*city)
            .badges(vec![wire::ChipDto::new().label(*status)])
            .facts(vec![wire::FactDto::new().label("Works").value(*works)])
            .metric_label("Visitors this month").metric_value(*visitors);
        let choices = MUSEUMS.iter().enumerate().map(|(index, m)|
            Button::new(m.0, "choose").parameters(serde_json::json!({"index":index})).into()
        ).collect::<Vec<Component>>();
        Some(VerticalLayout::new(parts![
            HorizontalLayout::new(choices), header,
            Card::new(Text::new(format!("{name} lends and borrows through the network."))).title(Text::new("About")),
            Card::new(Text::new(*news)).title(Text::new("Recent news")),
        ]).into())
    }
}

#[actions]
impl MuseumOverview {
    #[action]
    fn choose(&mut self, p: Parameters) -> Effect {
        self.selected = p.0["index"].as_i64().unwrap_or_default().clamp(0, 2);
        Effect::Refresh
    }
}
