// Each message pairs a visitor name with the text they wrote.
use mateu::prelude::*;

#[ui("/visitor-messages")]
#[derive(Default)]
pub struct VisitorMessages {}

impl Page for VisitorMessages {
    fn component(&self) -> Option<Component> {
        Some(MessageList::new(vec![
            wire::MessageListItemDto::new().text("Wonderful tour!").user_name("Ada"),
            wire::MessageListItemDto::new().text("Thank you!").user_name("Sam"),
        ]).into())
    }
}
