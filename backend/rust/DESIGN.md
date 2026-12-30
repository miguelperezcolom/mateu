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
| `mateu/src/dates.rs` | The dates of `chrono` as fields (feature `chrono`). |
| `mateu/src/model.rs` | `Model` (a page with its type erased), `FieldValue` (what a field can be), `Facets`. |
| `mateu/src/hooks.rs` | `Page` and `AppPage`: what a type says about itself at run time. Every method has a default. |
| `mateu/src/probe.rs` | How the macros find out whether a type implements an optional trait. |
| `mateu/src/component.rs`, `effect.rs` | The components built in code; what an action asks for and what it answers. |
| `mateu/src/wire/generated.rs` | The DTOs, generated. Never by hand: a test fails when they are stale. |
| `mateu/src/core/mod.rs` | `Mateu`, its builder and `handle`: who is asked for an answer, in order. |
| `mateu/src/core/{request,sync,increment}.rs` | A request over a page: filled, drawn or run. |
| `mateu/src/core/{drawing,view,header,forms,fields,parts,app}.rs` | From a page to components. `Drawing` is the context, passed and cloned; there are no globals. |
| `mateu/src/core/{access,state,seals,validation,expression,rows}.rs` | Who may what, the state both ways, and what is checked. |
| `mateu/src/core/way.rs` | The levels down to a page and what the browser is told of them, for the routes in code and in YAML. |
| `mateu/src/core/reach.rs` | Which addresses open a page or a record, and whether the caller may open one of them. |
| `mateu/src/core/same_rows.rs` | Which stored row each posted one is, when a record is saved. |
| `mateu/src/core/routes.rs` | `Route`: the routes written in code, and their tabs. |
| `mateu/src/inbox.rs`, `core/shell.rs` | The bell and the search of the shell: their traits and the store of the messages, and what the shell asks. |
| `mateu/src/uploads.rs`, `http/uploads.rs` | `FileStorage` and `LocalFiles`; the ticket of a field, the bytes that come and the file that goes. |
| `mateu/src/idempotency.rs`, `core/once.rs` | `IdempotencyStore` and the one in memory; the key of a request, claimed where its change is made. |
| `mateu/src/live.rs`, `core/live.rs` | `Live` and `PresenceStore`; the stream of an application, and who else is on a record. |
| `mateu/src/push.rs`, `core/phones.rs` | `Push`, its sender and its tokens, and Expo's; the phones that give theirs. |
| `mateu/src/step_up.rs`, `core/confirmed.rs` | `StepUpProvider` and `Totp`; what holds an action until the user confirms, and the proof. |
| `mateu/src/saved_views.rs`, `core/views.rs` | `SavedViewStore`, and what a list asks of it. |
| `mateu/src/{export,document}.rs`, `listing/export.rs` | The files a list leaves as; the documents an action answers with. |
| `mateu/src/rest.rs` | `RestCall` and `RestSource`: calls to other servers written in code. |
| `mateu/src/core/dev.rs` | While an application is being written: what looks at the files, and what tells the browsers. |
| `mateu/src/core/timer.rs` | Waiting with no runtime: one thread that wakes. |
| `mateu/src/listing/{mod,erased}.rs` | `Crud`, `List` and what else a list can be, typed and with their types erased. |
| `mateu/src/listing/{lists,records,search,columns,audit,islands}.rs` | A request over a list: where it is, a record's form, the rows, the grid, the history, and a list inside a page. |
| `mateu/src/matrix.rs` | The grid of cells: its builders and what an action reads of it (`MatrixChanges`). |
| `mateu/src/definitions/{files,access,specs}.rs` | The YAML files, their access keys, and a page as one caller sees it. |
| `mateu/src/definitions/{routes,sources,url,proxy}.rs` | The route table; the catalogue of sources and the calls the server makes. |
| `mateu/src/definitions/over.rs` | A definition over a screen in code: which one applies, what it keeps from the caller, and how it is drawn. |
| `mateu/src/definitions/translations.rs` | The texts by language, and `${i18n.key}`. Resolved after the access keys, in each answer. |
| `mateu/src/definitions/{nodes,steps,header,templates,shell}.rs` | From a YAML node to the wire. |
| `mateu/src/{editable,collection}.rs` | A view with its edition; a collection beside the detail of one of its rows. |
| `mateu/src/http/`, `axum.rs` | The protocol over HTTP with no server, and the adapter. `http/{page,renderer}.rs`: the web page and its files. |

## Who adds what, where

The core asks each family of screens through a function that answers `None` when the request is not for it. A family
works in its own folder and reads the core; it changes the core only to fix it.

| Family | Code | Entry points | Fixtures and gaps |
|---|---|---|---|
| Lists: CRUD, listings, matrix, subresources, routed tabs | `listing/` | `listing::before(exchange)`, `AnyCrud`, `AnyListing` | `tests/conformance/fixtures/{listings,routed}.rs`, `tests/lists.rs` |
| Wizard and archetypes | `wizard/`, `editable.rs`, `collection.rs` | `wizard::for_type(exchange, page)`, `editable::before`, `collection::for_type` | `fixtures/definitions.rs` |
| YAML pages, routes and sources; templates, dashboards | `definitions/` | `definitions::routed` (first of all), `before`, `finished` (every answer), `composed` | `fixtures/definitions.rs` |

- **The user's trait and the core's are two.** `trait Crud { type Row; … }` is typed; `AnyCrud` is object-safe, and
  `impl<T: Crud> AnyCrud for T` joins them. The page's `facets().crud` gives it back.
- **A new optional trait** is a word in `FACETS` (`mateu-macros/src/lib.rs`), a `facet!` line in `probe.rs` and a
  member of `Facets`. `listing` and `wizard` are already there.
- **A new option** is a line in `options.rs` and a member in `meta.rs`.
- `Drawing::mode` is View, Edit or New: the form of a record is drawn, bound and checked by the core with it set.
- `fixtures/routed.rs::sealed` puts a real seal where a request of the corpus has `<seal>`;
  `fixtures/definitions.rs::server_of` gives the YAML cases their own server.
- A passing case leaves `KNOWN_GAPS` (`fixtures/mod.rs`), which is empty now. The run fails if it is still there.

- `tests/corpora/` walks the access tables all the backends share (`conformance/who-sees-what`, `lists-in-tabs`). The
  head of each file names the TypeScript test it follows and every case it leaves out, with the reason.
  They are not in the published crate, and need the repository.
- `master-detail` and `master-detail-home` of `page-kinds.json` are not walked: this backend, as TypeScript's, has no
  page of that kind. A list beside the detail of its rows is `CollectionDetail`.
- Not read by any page yet: the query of an address (`?ownerId=…`). It says nothing of any field.

## Decisions

- **Only what is declared runs.** A method is an action if it has an attribute. `#[handler]` is for the ones a
  trigger, a field action or a selection names: they run and the page does not list them. An action the caller may not
  run, or that the page hides, is refused before any of the application's code runs as an action; the page's own
  `opened`, `is_hidden` and `is_disabled` are asked first.
- **What the caller cannot change travels sealed** (`_pageSeal`): signed, for one page, one record and one caller.
  The posted value of a locked field is not looked at. Without a seal the field has the value a new page starts with,
  so a page that decides something serious on a locked value must read it itself in `opened`. Several instances behind
  a balancer need the same `.secret()` (or `MATEU_UPLOADS_SECRET`); with none, each process makes its own.
- **What a list is about comes from its address or from the seal of the page that embeds it** (`_seal`: one list, one
  field of one page, one caller, eight hours), never from the request. A list with no route is refused without it.
  What a field of the page says is as good as the field: one the user can write is theirs to choose, one they
  cannot is the page's (or the record's). On a record's form a value just typed feeds no list until it is saved.
  A list that code shows in a dialog (`Component::view`) is about what the code gave it, unless that is what the
  user typed: then it goes with no seal and is refused.
- **The seal says the parent, and the store says whose a record is.** With a valid seal for parent 7, somebody can ask
  for a record of parent 8 by its id. As in TypeScript, `get(id)`, `save` and `delete` are called with the list's fields
  filled from the seal, and nothing else is checked: only the store knows the parent of a record. A `get` that looks
  at the id alone answers it, so a `get` with a parent has to filter by it.
- **A closed address closes what it opens.** A request can name a page by its type, or a record in its state, its
  parameters or its route. Each is checked against every address that would open it (`core/reach.rs`), and a record by
  the id the store gives it too, since `07` may find 7. An action over ticked rows is the list's, not the record's.
- **A row keeps what its form does not say.** The rows of a list in a record are laid over the stored ones. When
  nobody can tell which one a row is, the save is refused and nothing is lost. An `id` the caller sees avoids it.
- **A definition over a screen in code draws it, and the rules of both hold.** A `viewModel` with a layout says how a
  form is drawn; `Kept` (`core/access.rs`) has what the definitions hide, lock or refuse to the caller, and `Who` takes
  it to every access check, so no check can forget it. At a route of the definition its own rules count; anywhere else
  the screen is asked for, those of all its definitions. They are of the type: what a file closes of a form inside
  (`supplier-name`) is closed in every form of that type of the answer. `build()` still stops for what would be ignored:
  a `layoutDelta`, triggers, a field or an action the screen does not have, a layout over an app, a list, a wizard or
  a page that draws itself, and a file with the name of the screen's route that does not say `viewModel`.
- **The store says what a record is.** A form is laid over the stored record, and the buttons of a list get the
  selected rows and the open record as `get` answers them; the browser only says which ones. A plain `List` has no
  `get`: its selected rows are the posted ones, to be looked up again by the action.
- **A value that cannot be read is not saved as another.** `""` or `300` in a `u8` is an error of that field when a
  button runs, and so is a list with one element that cannot be read. An `#[action]` checks nothing, as in the other
  backends: the field has its first value there.
- **An integer above 2^53 comes back rounded, and what was stored wins.** The wire is not changed: a posted number that
  is the nearest one a browser has to the stored value is that value, untouched. Typed ones and ids are the
  application's to keep as texts.
- **The work of a request is in proportion to its size.** The stored rows are indexed to tell which one each posted row
  is (`same_rows.rs`), with a limit after which the save is refused. The state is written flat from what it holds and
  never from what is flat already, down to 16 levels.
- **A drawer over a list says which record it is of, and is checked as its page is.** `_recordId` in the state of its form
  is only an address: the same rules open it. The id the user wrote in the form never says it.
- **A store of the application's is an object-safe trait that answers `Pending`**, a boxed future: `InboxStore`. A trait
  of a screen is two (above), because its type is known; a store is only ever a `Box<dyn …>`.
- **A stream is an answer whose rest comes later** (`Http::exchange`), like a file. It has no runtime of its own: `Chunks`
  gives a piece when it is asked. One that nobody reads is cut, and the browser starts again from what there is.
- **A tab on a record is judged as a request for that page**, with the same checks. Who could not open it is answered as if
  there were nobody.
- **Before a change, one call** (`exchange.about_to_run(owner, names)`), after every check: it holds the action if the user
  has to confirm it, by what is really done and not by what was asked, and then claims the key. New code that writes calls it
  there: before the checks, somebody refused would read the answer another request had. The answer goes up as an error,
  so code that catches errors lets it pass.
- **A field gets its upload ticket when the answer is finished**, after every rule that could close it, and not where the
  field is drawn: a page in YAML, one in code and one over the other pass by the same place.
- **A stored file is never a page of this server.** Only pictures are shown; the rest is downloaded, with a policy that
  runs nothing.
- **A type is named on the wire by its name, with no module.** Two lists, or two types with a list inside, with one
  name stop `build()`. Two plain forms can share it: no request says it.
- **The build id is a digest of the metadata of every type and of the pages in YAML**, with no address in it: it is the
  same in each instance.
- **A panic in a page is an error of that request.** The user reads a reference; the log has the rest.
- **Identity is the host's.** Mateu reads no token and believes no header: the authentication layer leaves an
  `Identity` in the request's extensions.
- **The definitions are read once, in `build()`, and a mistake in them stops it.** The other backends read them while
  they run and refuse what depends on a broken file. Here nothing is served until the file is right, which is simpler
  and never opens what it should close. No request reaches the file system: a page is looked for among the files read.
- **`yaml-rust2` reads the YAML.** serde_yaml is archived, and its forks (serde_norway, serde_yaml_ng) had their last
  release in 2024. yaml-rust2 is maintained (0.13.2, November 2026), is pure Rust, reads YAML 1.2 and needs Rust 1.85.
  serde-saphyr needs 1.89, and saphyr's API is still moving (0.5.0 is of December 2026). Only `definitions/files.rs`
  knows which one it is.
- **The crate makes no HTTP calls.** `MateuBuilder::fetcher` takes the application's client. What is called comes from
  the definition, with what the caller may not see or change taken from the page and not from the request.
- **The scripts of a jar are sent as they are in it.** What a jar has inside is what a gzip has: only its header and its
  end are added. The files of a folder are not compressed.
- `#![forbid(unsafe_code)]`, few dependencies, and every version is the one the release stamps (`0.0.0-dev` here).
