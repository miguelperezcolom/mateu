# Pages and shell (Rust)

```rust
use mateu::prelude::*;

#[ui("/home", title = "My app")]
#[derive(Default)]
pub struct Home {
    #[field(plain_text)]
    welcome: String,
}

#[ui("", app = "My app")]
#[derive(Default)]
pub struct Shell {}

#[actions]
impl Shell {
    #[menu_item("Home", view = Home)]
    fn home(&self) {}
}
```

Register every screen: `Mateu::new().page::<Shell>().page::<Home>().build()?`. A macro misspelling is
a compile error; `build()` refuses what is not sound. Live updates, inbox and presence are options of
`app(...)`; see the manual.

## Wizard hooks, refusals, route parameters and names

`step_applies(step)` passes a step over, both ways. `before_step(from, to)` runs before every move: `None` lets it
happen; to refuse, answer `Some(Message::error("No seats left").into())`, which leaves the screen as the user has it. A
refusal, here or in any action, is a message with the error variant, not an `Err`. The wizard's `#[toolbar]` and
`#[button]` methods run on the step as it is. The rules on a step's fields (hidden, disabled, required) apply as in any form, and a required field that is hidden does not stop the step.

A route with parameters (`#[ui("/orders/:orderId")]`) fills the field called `order_id` from the address; a query is not
part of the route. Who is asking is an `Option<mateu::Identity>` parameter of the action, or what `Page::opened` is given.

Names travel in camelCase, so an expression says `state.birthDate`, not `state.birth_date`; one that names a field as the
source does is logged once, with the name it should have. `options(field)` is asked with the wire name and, if that
answers nothing, with the source name.
