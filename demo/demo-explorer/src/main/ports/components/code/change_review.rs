// A change under review. A line's number opens a form under it (with Shift, for all the lines from the
// last one); the comments are kept in the page and sent together.
use mateu::prelude::*;

const BEFORE: &str = r#"# Opening hours and prices of the museum.
rooms:
  - name: Klimt
    capacity: 40
    guide: Ana
  - name: Schiele
    capacity: 25
prices:
  adult: 19.0
  child: 9.5
  # Children under six come in free.
  free_until: 6
cafe:
  opens: "10:00"
  closes: "18:00"
"#;

const AFTER: &str = r#"# Opening hours and prices of the museum.
rooms:
  - name: Klimt
    capacity: 55
    guide: Ana
    audio: true
  - name: Schiele
    capacity: 25
prices:
  adult: 21.0
  child: 9.5
  # Children under six come in free.
  free_until: 6
cafe:
  opens: "10:00"
  closes: "18:00"
"#;

#[model]
#[derive(Default, Clone)]
pub struct Remark {
    line: i64,
    end_line: i64,
    side: String,
    author: String,
    text: String,
    sent: bool,
}

#[ui("/change-review", title = "Review a change")]
pub struct ChangeReview {
    remarks: Vec<Remark>,
    /// The lines being commented on; 0: none.
    line: i64,
    end_line: i64,
    side: String,
    comment: String,
}

impl Default for ChangeReview {
    fn default() -> Self {
        let first = Remark { line: 10, end_line: 10, side: "after".into(), author: "Ana".into(), text: "Is this for the whole year?".into(), sent: true };
        Self { remarks: vec![first], line: 0, end_line: 0, side: "after".into(), comment: String::new() }
    }
}

impl Page for ChangeReview {
    fn component(&self) -> Option<Component> {
        let mut notes: Vec<CodeNote> =
            self.remarks.iter().enumerate().map(|(at, r)| CodeNote::new(r.line).end_line(r.end_line).side(r.side.clone()).content(written(r, at))).collect();
        if self.line > 0 {
            notes.push(CodeNote::new(self.line).end_line(self.end_line).side(self.side.clone()).content(form()));
        }
        let code = Code::new(AFTER)
            .id("review")
            .file_name("museum.yaml")
            .before(BEFORE)
            .side_by_side(true)
            .line_numbers(true)
            .line_action_id("commentOn")
            .notes(notes)
            .style("width: 100%;");
        Some(VerticalLayout::new(parts![self.to_send(), code]).spacing(true).into())
    }
}

impl ChangeReview {
    fn waiting(&self) -> usize {
        self.remarks.iter().filter(|r| !r.sent).count()
    }

    /// What is waiting to be sent, over the code.
    fn to_send(&self) -> Component {
        let content = match self.waiting() {
            0 => parts![Text::new("Click a line's number to comment on it, and another with Shift for several.")],
            waiting => {
                let label = if waiting == 1 { "Send 1 comment".to_string() } else { format!("Send {waiting} comments") };
                parts![Button::new(label, "send").button_style("primary"), Text::new("Nobody else sees them until then.")]
            }
        };
        HorizontalLayout::new(content).spacing(true).wrap(true).into()
    }
}

fn written(remark: &Remark, at: usize) -> Component {
    let mut comment = wire::CommentDto::new().author(remark.author.clone()).text(remark.text.clone());
    if !remark.sent {
        comment = comment.timestamp("Not sent yet");
    }
    let thread = Component::from(wire::CommentThreadDto::new().comments(vec![comment]));
    if remark.sent {
        return thread;
    }
    let remove = Button::new("Remove", "remove").parameters(serde_json::json!({"at": at})).button_style("tertiary").size("small");
    VerticalLayout::new(parts![thread, remove]).into()
}

fn form() -> Component {
    let field = FormField::new("comment").label("Comment").data_type("string").stereotype("textarea").style("width: 100%;");
    let buttons = HorizontalLayout::new(parts![
        Button::new("Add to the review", "add").button_style("primary"),
        Button::new("Cancel", "cancel").button_style("tertiary")
    ])
    .spacing(true);
    VerticalLayout::new(parts![field, buttons]).spacing(true).into()
}

#[actions]
impl ChangeReview {
    #[action]
    fn comment_on(&mut self, call: &Call) -> Vec<Effect> {
        let number = |name: &str| call.parameters.get(name).and_then(|v| v.as_i64());
        self.line = number("_line").unwrap_or_default();
        self.end_line = number("_endLine").unwrap_or(self.line);
        self.side = call.parameters.get("_side").and_then(|v| v.as_str()).unwrap_or("after").into();
        vec![Effect::Refresh, UiCommand::focus("comment").into()] // what was written in the form stays
    }

    #[action]
    fn add(&mut self) -> Effect {
        if self.comment.trim().is_empty() {
            return Message::invalid("comment", "Write the comment first").into();
        }
        let (side, text) = (self.side.clone(), self.comment.trim().to_string());
        self.remarks.push(Remark { line: self.line, end_line: self.end_line, side, author: "You".into(), text, sent: false });
        self.cancel()
    }

    #[action]
    fn cancel(&mut self) -> Effect {
        self.line = 0;
        self.end_line = 0;
        self.comment.clear();
        Effect::Refresh
    }

    #[action]
    fn remove(&mut self, call: &Call) -> Effect {
        let at = call.parameters.get("at").and_then(|v| v.as_u64()).unwrap_or(u64::MAX) as usize;
        if at < self.remarks.len() {
            self.remarks.remove(at);
        }
        Effect::Refresh
    }

    #[action]
    fn send(&mut self) -> Vec<Effect> {
        let sent = self.waiting();
        // here they would be saved, all at once
        self.remarks.iter_mut().for_each(|r| r.sent = true);
        let said = if sent == 1 { "1 comment sent".to_string() } else { format!("{sent} comments sent") };
        vec![Effect::Refresh, Message::success(said).into()]
    }
}
