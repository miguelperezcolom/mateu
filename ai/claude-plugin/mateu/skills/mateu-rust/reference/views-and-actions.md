# Views and actions (Rust)

## Fields

The type gives the control: `String`, integers and decimals, `bool`, an enum with
`#[derive(Choices)]`, `Vec` of `#[model]` rows (grid), a `#[model]` struct (nested form);
`Option<T>` may be empty. `#[field(...)]`: `required`, `min`, `max`, `length(max = 500)`,
`pattern(regexp = "…", message = "…")` (no look-around), `section`, `tab`, `multiline`, `read_only`,
`plain_text`, `stereotype`, `generated_value`, `file_upload(…)`.

- Free text in a combobox: `#[field(stereotype = "combobox", allow_custom_value)]`
- A list whose rows are fixed: `#[field(not_creatable, not_deletable)]`

```rust
use mateu::prelude::*;

#[derive(Debug, Clone, Copy, Default, Choices)]
pub enum Topic {
    #[default]
    Booking,
    Invoice,
}

#[ui("/contact", title = "Contact")]
#[derive(Default)]
pub struct Contact {
    #[field(required)]
    name: String,
    topic: Topic,
    #[field(required, multiline, length(max = 500))]
    message: String,
}

#[actions]
impl Contact {
    #[button]
    fn send(&mut self) -> Message {
        let thanks = format!("Thank you, {}", self.name);
        *self = Self::default();
        Message::new(thanks)
    }
}
```

## What an action returns

`Message::invalid("email", "Already used")`: a field is wrong and only the server can tell, and it says so in its place.

A `Message`, a `String` (shown as a message), a `UiCommand` (`UiCommand::focus("amount")`), a
component (`Drawer`, `Dialog`), an `Effect` (`Effect::Refresh` draws the page again), a `Vec` of
them, or a `Result` of any. An action takes `&self` or `&mut self` and may be `async`. The text of a
`UserError` reaches the user; other errors are logged and the user reads a reference.

```rust
use mateu::prelude::*;

#[ui("/till", title = "Till")]
#[derive(Default)]
struct Till {
    amount: i32,
}

#[actions]
impl Till {
    #[button]
    fn add_line(&self) -> Vec<Effect> {
        vec![Message::success("Line added").into(), UiCommand::focus("amount").into()]
    }
}
```
