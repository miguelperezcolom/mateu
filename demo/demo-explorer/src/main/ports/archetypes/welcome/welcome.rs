// The two calls to action lead the museum landing page.
use mateu::prelude::*;

#[ui("/welcome")]
#[derive(Default)]
pub struct MuseumWelcome {}

impl Page for MuseumWelcome {
    fn component(&self) -> Option<Component> {
        let tile = |title: &str, text: &str| {
            Card::new(wire::MarkdownDto::new().markdown(text))
                .title(Text::new(title))
        };
        let hero = HeroSection::new("Welcome to the City Museum")
            .overline("Good morning").tone("plum").centered(true)
            .subtitle("Five thousand years of art, three floors, one afternoon")
            .child(Button::new("Plan your visit", "planVisit").button_style("primary"))
            .child(Button::new("Browse the collection", "browse"));
        Some(VerticalLayout::new(parts![
            hero,
            tile("Open today", "10:00 – 18:00 · late opening on Fridays until 21:00"),
            tile("On view", "**Impressions of light** — 64 paintings, until 12 January"),
            tile("Members", "Free entry, previews and 10% in the shop."),
        ]).into())
    }
}

#[actions]
impl MuseumWelcome {
    #[action]
    fn plan_visit(&self) -> Message { Message::success("Your visit planner would open here.") }
    #[action]
    fn browse(&self) -> Message { Message::new("The collection would open here.") }
}
