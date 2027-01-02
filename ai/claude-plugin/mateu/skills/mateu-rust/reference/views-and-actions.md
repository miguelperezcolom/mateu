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

## The request, the address, the page's start

`Page::opened` runs on **every request** (load and each action, as Java's `Hydratable`), after the
fields are filled from the browser: set what the user may change only when `request.is_load()`.
`RequestContext` has `route`, `query`, `action_id` and `app_state` (the `#[app_context]` values).
A field takes: route > what the browser holds > query > `Default`. An enum in an address is its wire
value (`COAST`) or the variant (`Coast`).

```rust
use mateu::prelude::*;
use serde_json::Value;

#[derive(Debug, Clone, Copy, Default, Choices)]
enum Company {
    #[default]
    Coast,
    City,
}

#[derive(Choices)]
enum Hotel {
    Palma,
    Madrid,
}

#[ui("", app = "Finance")]
#[derive(Default)]
struct Shell {}

#[actions]
impl Shell {
    #[app_context(label = "Hotel", default_value = "PALMA")]
    fn hotel(&self) -> Hotel {
        Hotel::Palma
    }
}

#[ui(
    "/report/:company",
    title = "Report",
    trigger(on = "OnLoad", action = "load_figures"),
    trigger(on = "OnValueChange", action = "load_figures", property_name = "company")
)]
#[derive(Default)]
struct Report {
    company: Option<Company>,
    year: Option<i32>,
    #[field(read_only)]
    hotel: String,
    #[field(read_only)]
    figures: String,
    cards: Component,
    chart: Component,
}

impl Page for Report {
    fn opened(&mut self, request: &RequestContext) {
        // Runs for a load and before every action: what the user may change is set on a load, or only while empty.
        if request.is_load() {
            self.year.get_or_insert(2026);
        }
        self.hotel = request.app_state.get("hotel").and_then(Value::as_str).unwrap_or("PALMA").into();
        self.cards = MetricCard::new("Revenue", "1.2M").action_id("load_figures").into();
        let chart = wire::ChartDto::new()
            .chart_type(wire::ChartTypeDto::Bar)
            .chart_data(wire::ChartDataDto::new().labels(["May".to_string(), "June".to_string()]))
            .chart_options(wire::ChartOptionsDto::new().maintain_aspect_ratio(false));
        // A chart keeps its proportions unless its options say otherwise: then it takes this height.
        self.chart = Component::from(chart).style("height: 320px");
    }
}

#[actions]
impl Report {
    #[action]
    fn load_figures(&mut self) -> Effect {
        self.figures = format!("{:?} in {:?}", self.company, self.year);
        Effect::State
    }
}
```

- An action id is the method in camelCase on the wire; name it as the method is written
  (`load_figures`). An id with no method does nothing and is said in the log.
- On change: `trigger(on = "OnValueChange", action = "…", property_name = "…")` on `#[ui]`.

## Components

Builders in the prelude (`Text`, `Button`, `VerticalLayout`, `Card`, `MetricCard`, `Scoreboard`,
`Notice`, `Drawer`, `Dialog`, `Grid`, `MessageList`, `Code`…: see `mateu/src/component.rs`),
`mateu::matrix::MatrixGrid`, and any other wire component as `wire::<Name>Dto` with `.into()`
(`wire::ChartDto`, `wire::KanbanDto`, `wire::CommentThreadDto`: see `mateu/src/wire/generated.rs`).
