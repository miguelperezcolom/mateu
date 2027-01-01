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
