# AGENTS.md

Guidance for AI coding assistants (Claude Code, Codex, Cursor, Copilot…) working in this project.
`CLAUDE.md` imports this file, so both conventions read the same text.

## What this is

A [Mateu](https://mateu.io) app in **Rust** (1.88 or later). Mateu is a model-driven UI system: a struct is a screen,
its fields are the form and its methods are the buttons. This server answers the Mateu wire
(`POST /mateu/v3/sync/{route}`) and any Mateu renderer draws it.

## Files

```
src/views.rs       the UI: Shell (the menu), Home and Contact (a form)
src/products.rs    a CRUD: one record struct, one list struct and `impl Crud`
src/lib.rs         app(): the screens the application has
src/main.rs        the server, on axum
tests/starter.rs   the screens, asked for as a renderer does
```

`cargo run` serves the API on http://localhost:8080; `MATEU_UI=mateu-vaadin-<version>.jar cargo run`, the web page too.

## Add a screen

1. In `views.rs`, a struct with `#[ui("/route", title = "…")]` and `Default`.
2. In `lib.rs`, `.page::<views::TheScreen>()`: a screen that is not registered does not exist.
3. In `Shell`, a method with `#[menu_item("…", view = TheScreen)]`.

A CRUD is a struct with `impl Crud`: `fetch`, `get`, `save` and `delete`. Copy `products.rs` and put your store in it.

## Rules

- **What a field starts with is its `Default`.** A page is made new for each request: keep shared data in a store or a
  service, never in the page.
- **Only what is declared runs.** A method with `#[button]`, `#[toolbar]`, `#[action]` or `#[handler]`; nothing else.
- **A `#[button]` checks the form first; an `#[action]` does not.**
- **What an enum travels as** is its name in capitals: `SomethingElse` is `SOMETHING_ELSE`.
- **Identity comes from the host.** Your authentication layer leaves a `mateu::Identity` in the request's extensions;
  Mateu reads no token. Then `eyes_only(roles = ["admin"])` on a page, a field or a method closes it.
- A wrong option is a compile error that lists the right ones. Do not write routes or frontend code for the UI.

Docs: https://mateu.io · For AI tools: https://mateu.io/llms.txt · Source: https://github.com/miguelperezcolom/mateu
