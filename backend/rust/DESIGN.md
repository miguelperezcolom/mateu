# Mateu for Rust

A struct is a screen, its fields are the form and its methods are the actions. The server answers Mateu's JSON, so
every renderer serves it. What is right is what `conformance/cases` says: when another backend and a golden
disagree, the golden wins.

```
cargo test                                   # everything
cargo test --test conformance -- tabs        # the cases whose name has "tabs"
CONFORMANCE_DUMP=/tmp/d cargo test --test conformance -- tabs   # and what they answer beside what they should
cargo run -p wire-gen                        # after a change in backend/shared/uidl/wire-schema.json
TRYBUILD=overwrite cargo test --test macros  # after a change in the macros' errors
```

## Where things are

| Path | What |
|---|---|
| `mateu-macros/src/options.rs` | Every option of every attribute, in one table per place (page, field, method). |
| `mateu-macros/src/lib.rs` | `#[ui]`, `#[model]`, `#[actions]`, `Choices`: they write the metadata and `impl Model`. |
| `mateu/src/meta.rs` | The metadata: one struct per option group. An option is a line in `options.rs` and a member here. |
| `mateu/src/model.rs` | `Model` (a page with its type erased), `FieldValue` (what a field can be), `Facets`. |
| `mateu/src/hooks.rs` | `Page` and `AppPage`: what a type says about itself at run time. Every method has a default. |
| `mateu/src/probe.rs` | How the macros find out whether a type implements an optional trait. |
| `mateu/src/component.rs`, `effect.rs` | The components built in code; what an action asks for and what it answers. |
| `mateu/src/wire/generated.rs` | The DTOs, generated. Never by hand: a test fails when they are stale. |
| `mateu/src/core/mod.rs` | `Mateu`, its builder and `handle`: who is asked for an answer, in order. |
| `mateu/src/core/{request,sync,increment}.rs` | A request over a page: filled, drawn or run. |
| `mateu/src/core/{drawing,view,header,forms,fields,parts,app}.rs` | From a page to components. `Drawing` is the context, passed and cloned; there are no globals. |
| `mateu/src/core/{access,state,seals,validation,expression,rows}.rs` | Who may what, the state both ways, and what is checked. |
| `mateu/src/http/`, `axum.rs` | The protocol over HTTP with no server, and the adapter. |

## Who adds what, where

The core asks each family of screens through a function that answers `None` when the request is not for it. A family
works in its own folder and reads the core; it changes the core only to fix it.

| Family | Code | Entry points | Fixtures and gaps |
|---|---|---|---|
| Lists: CRUD, listings, matrix, subresources, routed tabs | `listing/` | `listing::before(exchange)`, `AnyListing` | `tests/conformance/fixtures/listings.rs` |
| Wizard and archetypes | `wizard/` | `wizard::for_type(exchange, page)`, `AnyWizard` | `fixtures/definitions.rs` |
| YAML pages, routes and sources; templates, dashboards | `definitions/` | `definitions::before(exchange)`, `definitions::composed(page)` | `fixtures/definitions.rs` |

- **The user's trait and the core's are two.** `trait Crud { type Row; … }` is typed; `AnyListing` is object-safe, and
  `impl<T: Crud> AnyListing for T` joins them. The page's `facets().listing` gives it back.
- **A new optional trait** is a word in `FACETS` (`mateu-macros/src/lib.rs`), a `facet!` line in `probe.rs` and a
  member of `Facets`. `listing` and `wizard` are already there.
- **A new option** is a line in `options.rs` and a member in `meta.rs`. Most of those of lists are already read
  (`hidden_in_list`, `aggregate`, `main_filter`…) and nothing uses them yet.
- `Drawing::mode` is View, Edit or New: the form of a record is drawn, bound and checked by the core with it set.
- `fixtures/listings.rs::sealed` puts a real seal where a request of the corpus has `<seal>`;
  `fixtures/definitions.rs::server_of` gives the YAML cases their own server.
- A passing case leaves its file's `KNOWN_GAPS`. The run fails if it is still there.

## Decisions

- **Only what is declared runs.** A method is an action if it has an attribute. `#[handler]` is for the ones a
  trigger, a field action or a selection names: they run and the page does not list them. An action the caller may not
  run, or that the page hides, is refused before any of the application's code runs as an action; the page's own
  `opened`, `is_hidden` and `is_disabled` are asked first.
- **What the caller cannot change travels sealed** (`_pageSeal`): signed, for one page, one record and one caller.
  The posted value of a locked field is not looked at. Without a seal the field has the value a new page starts with,
  so a page that decides something serious on a locked value must read it itself in `opened`. Several instances behind
  a balancer need the same `.secret()` (or `MATEU_UPLOADS_SECRET`); with none, each process makes its own.
- **A value that cannot be read is not saved as another.** `""` or `300` in a `u8` is an error of that field when a
  button runs. An `#[action]` checks nothing, as in the other backends: the field has its first value there.
- **A panic in a page is an error of that request.** The user reads a reference; the log has the rest.
- **Identity is the host's.** Mateu reads no token and believes no header: the authentication layer leaves an
  `Identity` in the request's extensions.
- `#![forbid(unsafe_code)]`, few dependencies, and every version is the one the release stamps (`0.0.0-dev` here).
