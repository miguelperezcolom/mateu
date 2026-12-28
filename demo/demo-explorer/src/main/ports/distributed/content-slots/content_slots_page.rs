// The host supplies the news and tips or shows their fallbacks.
use mateu::prelude::*;

#[ui("/content-slots", title = "Content slots")]
pub struct ContentSlots {
    #[field(read_only)] screen: String,
    #[field(content_slot("explorer.distributed.news", "No news today (the content service did not answer)"))] news: String,
    #[field(content_slot("explorer.distributed.tips", "Tip: the content service is slow today — this is the slot's fallback"))] tips: String,
}

impl Default for ContentSlots {
    fn default() -> Self {
        Self {
            screen: "A screen with two content slots".into(),
            news: "".into(),
            tips: "".into(),
        }
    }
}
