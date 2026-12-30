// Keep the exhibition overview visible while opening the three panels.
use mateu::prelude::*;

#[ui("/foldout", title = "Impressions of light")]
#[derive(Default)]
pub struct ExhibitionFoldout;

impl Page for ExhibitionFoldout {
    fn component(&self) -> Option<Component> {
        let md = |s: &str| wire::MarkdownDto::new().markdown(s);
        let overview = md("**Impressions of light**\nGalleries 5–6 · 12 Jan – 30 Apr 2027\n\n64 works · 11 lenders · curator: A. Lindqvist");
        let works = wire::ChartDatasetDto::new().label("Works").data(vec![31.0, 12.0, 9.0, 12.0]);
        let data = wire::ChartDataDto::new().datasets(vec![works])
            .labels(["Own collection", "SMK", "Musée d'Orsay", "Others"].map(String::from));
        let chart = wire::ChartDto::new().chart_type(wire::ChartTypeDto::Bar).chart_data(data);
        Some(FoldoutLayout::new(overview).panels(vec![
            FoldoutPanel::new("Works", chart).subtitle("By lender"),
            FoldoutPanel::new("Budget", md("Spent **€182,000** of €240,000 (76%)."))
                .closed().summary(Text::new("76% spent")),
            FoldoutPanel::new("Risks", md("- Courier strike in January\n- Gallery 6 humidity"))
                .closed().summary(Text::new("2 open")),
        ]).navigation(serde_json::json!({
            "title": "Impressions of light", "parentLabel": "Exhibitions", "parentActionId": "toExhibitions",
            "previousActionId": "previousExhibition", "nextActionId": "nextExhibition"
        })).into())
    }
}

#[actions]
impl ExhibitionFoldout {
    #[action]
    fn to_exhibitions(&self) -> Message { Message::info("Would go back to the exhibitions list") }
    #[action]
    fn previous_exhibition(&self) -> Message { Message::info("Previous exhibition: Dutch drawings") }
    #[action]
    fn next_exhibition(&self) -> Message { Message::info("Next exhibition: Hokusai's Fuji") }
}
