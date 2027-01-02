---
name: mateu-rust
description: Build Mateu UIs in Rust (crate mateu, preview) — structs with #[ui] become forms, CRUDs, listings and an app shell, served on the Mateu wire so any Mateu renderer draws them. Use when writing or fixing a Rust Mateu app: #[ui], #[field], #[actions], #[model], Crud and List traits, menus, axum hosting, identity, tests. Triggers on mateu crate, #[ui(...)], #[actions], mateu::prelude, mateu::axum, MATEU_UI with .rs files.
---

# Mateu in Rust (preview)

The Rust server emits the **same wire** as the Java server, so the stock renderers draw it unchanged.
You write structs; **never** routes, templates or frontend code for the UI. Its API may change while
in preview, and it does not cover everything Java does (see "Not in yet" in the manual). Java →
skill `mateu`; Python → `mateu-python`; TypeScript → `mateu-typescript`; C# → `mateu-dotnet`.

## Setup

Rust 1.88+. The crate is not on crates.io yet:

```toml
[dependencies]
mateu = { git = "https://github.com/miguelperezcolom/mateu" }
tokio = { version = "1", features = ["macros", "rt-multi-thread"] }
```

```rust
use mateu::prelude::*;

#[ui("/hello", title = "Hello")]
#[derive(Default)]
struct Hello {
    #[field(required)]
    name: String,
}

#[actions]
impl Hello {
    #[button]
    fn greet(&self) -> Message {
        Message::new(format!("Hello {}", self.name))
    }
}

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    let mateu = Mateu::new().page::<Hello>().build()?;
    mateu::axum::serve_at(mateu, "127.0.0.1:8080").await?;
    Ok(())
}
```

A screen needs `Default`. To see it in a browser point `MATEU_UI` at the `io.mateu:mateu-vaadin` jar
of the same version (or its `static/` folder). Starting point: `backend/rust/starter`.

## Security

Mateu is the UI. It helps with security; your application is responsible for it. A new UI is open to
anybody: add the sign-in (https://mateu.io/deploy/sign-in/), a role on every type a request can open,
and check in your store whose data it is. https://mateu.io/deploy/who-secures-what/

## Rules that bite

- One `#[actions]` block per type; a method without an attribute can never be run from outside.
- The crate must be called `mateu` in `Cargo.toml`.
- What the server cannot read is an error of that field, never another value.
- Ids above 2^53 are rounded by a browser: make them `String`.
- `Page::opened` runs before every action too: guard what the user can change with `is_load()`.
- Views are per request: keep data in a store (`static` with a lock, or a database).
- `Editable` list: `#[field(version)]` on the editor stops one user overwriting another (reload/overwrite dialog); `save` gets the stored version and must increment it.
- `Crud`: `#[field(version)]` on the record is compared and incremented by the framework; `save` only stores it.

## References (read on demand)

- [components.md](reference/components.md) — every component and supplier: names, types, defaults,
  closed lists (generated from the sources). Search it before guessing a keyword.
- [views-and-actions.md](reference/views-and-actions.md) — fields, actions and what they answer, app
  context, query and route, `opened`, components.
- [crud-and-listings.md](reference/crud-and-listings.md) — `Crud`, `List`, record pages.
- [pages-and-shell.md](reference/pages-and-shell.md) — app shell and menu.
- [hosting-and-testing.md](reference/hosting-and-testing.md) — axum, options, tests.

Canonical docs: https://mateu.io/rust-user-manual/ · Parity: https://mateu.io/reference/parity/
