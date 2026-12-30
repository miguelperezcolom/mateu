// Use the same catalogue keys for the title, required name and greeting button.
use mateu::prelude::*;
#[ui("/i18n", title = "${i18n.explorer.i18n.title}")]
#[derive(Default)]
pub struct Greeting {
    #[field(required, label("${i18n.explorer.i18n.name}"))] name: String,
}

#[actions]
impl Greeting {
    #[button("${i18n.explorer.i18n.greet}")]
    fn greet(&self) -> Message { Message::new(format!("👋 {}", self.name)) }
}
