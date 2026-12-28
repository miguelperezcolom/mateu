// The first answer starts expanded.
use mateu::prelude::*;

#[ui("/visitor-questions")]
#[derive(Default)]
pub struct VisitorQuestions {}

impl Page for VisitorQuestions {
    fn component(&self) -> Option<Component> {
        Some(wire::FaqDto::new().items(vec![
            wire::FaqItemDto::new().question("When do you open?").answer("At 10:00").open(true),
            wire::FaqItemDto::new().question("Is entry free?").answer("On Sundays").open(false),
        ]).into())
    }
}
