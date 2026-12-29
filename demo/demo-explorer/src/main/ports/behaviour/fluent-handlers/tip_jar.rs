// Add one or five euros to the running total.
use mateu::prelude::*;
#[ui("/fluent-handlers")]
#[derive(Default)]
pub struct TipJar { tips: i64 }

impl Page for TipJar {
    fn component(&self) -> Option<Component> {
        Some(VerticalLayout::new(parts![
            Text::new("Tips today: ${state.tips} €"),
            HorizontalLayout::new(parts![Button::new("+1 €", "one"), Button::new("+5 €", "five")]).spacing(true)
        ]).into())
    }
}

#[actions]
impl TipJar {
    #[action] fn one(&mut self) -> Effect { self.tips += 1; Effect::Refresh }
    #[action] fn five(&mut self) -> Effect { self.tips += 5; Effect::Refresh }
}
