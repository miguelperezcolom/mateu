// Cycle through the eight planet routes declared in routes.yaml.
use mateu::prelude::*;
#[ui("/route-scopes")]
pub struct RouteScopesIsland { planet_id: i32 }

impl Default for RouteScopesIsland {
    fn default() -> Self { Self { planet_id: 1 } }
}

impl Page for RouteScopesIsland {
    fn component(&self) -> Option<Component> {
        Some(VerticalLayout::new(parts![
            HorizontalLayout::new(parts![
                Button::new("‹ Previous planet", "previous"), Button::new("Next planet ›", "next")
            ]).spacing(true),
            wire::MicroFrontendDto::new().base_url("").route(format!("/x/behaviour/route-scopes/planets/{}", self.planet_id))
        ]).into())
    }
}

#[actions]
impl RouteScopesIsland {
    #[action]
    fn previous(&mut self) -> Effect {
        self.planet_id = if self.planet_id <= 1 { 8 } else { self.planet_id - 1 };
        Effect::Refresh
    }
    #[action]
    fn next(&mut self) -> Effect {
        self.planet_id = if self.planet_id >= 8 { 1 } else { self.planet_id + 1 };
        Effect::Refresh
    }
}
