// Open a dialog, confirm a destructive action and choose whether to publish.
use mateu::prelude::*;

#[ui("/ask-user", title = "Ask the user")]
pub struct DialogsDemo {
    #[field(plain_text)] last_answer: String,
}

impl Default for DialogsDemo {
    fn default() -> Self {
        Self {
            last_answer: "nothing yet".into(),
        }
    }
}

#[actions]
impl DialogsDemo {
    #[button("Open dialog")]
    fn open_dialog(&self) -> Dialog {
        Dialog::new("Opening hours", Text::new("Monday to Friday, 9:00 – 18:00. Closed on public holidays."))
            .width("24rem").close_button_on_header(true)
    }

    #[button("Empty trash")]
    #[action(confirmation_required = true, confirmation_title = "Empty the trash",
        confirmation_message = "Everything in the trash is deleted for good.",
        confirmation_text = "Empty it", confirmation_denial_text = "Keep it")]
    fn empty_trash(&self) -> Message { Message::success("The trash is empty") }

    #[button("Publish")]
    fn publish(&self) -> Component {
        ConfirmDialog::new("Publish the article?").content(Text::new("Publish now, or keep it as a draft."))
            .can_cancel(true).can_reject(true).confirm_text("Publish").reject_text("Keep as draft")
            .confirm_action_id("published").reject_action_id("keptAsDraft").into()
    }

    #[action] fn published(&mut self) { self.last_answer = "published".into(); }
    #[action] fn kept_as_draft(&mut self) { self.last_answer = "kept as draft".into(); }
}
