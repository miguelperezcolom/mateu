// The three fields keep HTML, Markdown and HTML source respectively.
use mateu::prelude::*;

#[ui("/article", title = "Article")]
pub struct ArticleEditor {
    #[field(stereotype = "richText")] body: String,
    #[field(stereotype = "markdown")] summary: String,
    #[field(stereotype = "html")] footer: String,
}

impl Default for ArticleEditor {
    fn default() -> Self {
        Self { 
            body: "<p>Rooms with a <strong>sea view</strong> are booked first.</p>".into(),
            summary: "**Two** nights, *half board*.\n\n- airport transfer\n- late check-out".into(),
            footer: "<em>Prices include VAT.</em>".into(),
        }
    }
}

#[actions]
impl ArticleEditor {
    #[button]
    fn save(&self) -> Message { Message::success(format!("Body as stored: {}", self.body)) }
}
