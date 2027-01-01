# Mateu for Rust

Declare Rust structs, get the UI. A struct is a screen, its fields are the form and its methods are the buttons. The
server answers JSON that any [Mateu](https://mateu.io) renderer draws (web, mobile, IDE): there is no frontend code.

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

let server = Mateu::new().page::<Hello>().build().unwrap();
```

With axum (the default feature), serve it alone or beside your own routes:

```rust,no_run
# async fn run(server: mateu::Mateu) -> std::io::Result<()> {
let app = mateu::axum::router(server).route("/health", axum::routing::get(|| async { "ok" }));
axum::serve(tokio::net::TcpListener::bind("127.0.0.1:8080").await?, app).await
# }
```

`mateu::http::Http` is the same with no server: it takes a method, a path, headers and bytes.

`Page::opened` runs on every request, a load or an action (`RequestContext::is_load`). The request also says its
`route`, `query` (which fills the fields of the same names) and `app_state`. Wherever an action is named, write the
method as it is written in Rust.

## The web page

The page is a renderer, a jar on Maven Central (`io.mateu:mateu-vaadin`, `mateu-redwood`…). Point `MATEU_UI`, or
`HttpOptions::ui`, at the jar or at the `static/` folder in it. Without it the server answers the API only.

## Who is asking

Mateu reads no token and believes no header. Your authentication layer leaves a `mateu::Identity` in the request's
extensions, and `eyes_only`, `read_only_unless` and `disabled_unless` are checked against it. They decide what is shown
and what is run from these screens; the services behind them must still authorize their own operations.

## Screens written in YAML

`Mateu::new().definitions("specs/ui")`, or `MATEU_SPECS_DIR`, serves the pages, routes, menus and data sources of a
folder: `routes.yaml`, `sources.yaml`, `types.yaml`, `components.yaml`, `partials/`, `environments/` and a file for each
page. The files are read once, when the application is built. One that cannot be read, or that says something that would
be ignored, is an error there: what it says may be who can open a page.

A source with `proxy: true` is called by the server, so that its headers never reach the browser. The crate has no HTTP
client: give it yours.

```rust
use mateu::definitions::{Fetch, Fetched};

async fn call(fetch: Fetch) -> Result<Fetched, String> {
    // With reqwest: a client with `redirect(Policy::none())`, because the headers may carry secrets.
#   let _ = fetch;
    Ok(Fetched { status: 200, body: "[]".into() })
}

let server = mateu::Mateu::new()
    .fetcher(call)
    .secrets(|name| (name == "API_KEY").then(|| "from your vault".to_string()))
    .build();
```

`${secret.API_KEY}` that `secrets` does not know is read from `MATEU_SECRET_API_KEY`.

A file can also draw a screen in code: `{route: loan, viewModel: Loan, layout: loan.yaml}` in `routes.yaml`, or
`viewModel: Loan` in the file. The fields and the actions are those of the struct, with its rules; the access keys of
the file are added to them, wherever the screen is shown. A `layoutDelta` is not supported.

The texts of each language are in `translations/<locale>.yaml` (or in any file with `type: Translations` and `locale:`),
and a page or a screen in code names one as `${i18n.orders.title}`. The language is the one the browser asks for first.

## Settings

| Environment | In the code | What |
|---|---|---|
| `MATEU_UI` | `HttpOptions::ui` | The web renderer: its jar or its `static/` folder. |
| `MATEU_UPLOADS_SECRET` | `.secret(…)` | What signs the values the browser keeps for the server. Several instances must share it. |
| `MATEU_UPLOADS_MAX_BYTES` | | The largest file of a field that says none, with a `.file_storage(…)`: 100 MB. |
| `MATEU_UPLOADS_MAX_FILES_PER_TICKET` | | How many files a form can send of a field that takes several: 100. |
| `MATEU_IDEMPOTENCY_TTL_SECONDS` | `.idempotency_store(…)` | How long the answer to a change is kept, in case it is sent again: a day. |
| `MATEU_IDEMPOTENCY_MAX_ENTRIES`, `MATEU_IDEMPOTENCY_MAX_ENTRIES_PER_CALLER` | | How many are kept: 2000, and 100 of one caller. |
| `MATEU_IDEMPOTENCY_JOIN_SECONDS` | | How long the second request waits for the first: 60. |
| `MATEU_SAVED_VIEWS_STORAGE` | `.saved_views_in_browser(…)` | `browser` leaves the saved views there; they are on the server otherwise. |
| `MATEU_STEP_UP_SECRET` | `.step_up_secret(…)` | What signs that a user has confirmed who they are. Several instances must share it. |
| `MATEU_PUSH_EXPO_ENABLED`, `MATEU_PUSH_EXPO_URL`, `MATEU_PUSH_EXPO_ACCESS_TOKEN` | `.expo_push(…)` | Messages to the phones with Expo's service. |
| `MATEU_DEV` | `.live_reload(…)` | Reads the definitions again when they change: for development only. |
| `MATEU_CORS_ALLOWED_ORIGINS` | `HttpOptions::cors_origins` | The other origins that may call this server. |
| `MATEU_BUILD_ID` | `HttpOptions::build_id` | What tells one deployment from another. |
| `MATEU_ERRORS_DETAILED` | `.detailed_errors(…)` | Shows unexpected errors to the user: for development only. |
| `MATEU_SPECS_DIR` | `.definitions(…)` | The folder of the YAML definitions. |
| `MATEU_I18N_FALLBACK` | | The language of the texts that another one does not have: `en`. |
| `MATEU_ENVIRONMENT` | `.environment(…)` | The environment whose file says where the sources are. |
| `MATEU_SELF_BASE_URL` | `.self_base_url(…)` | The address of this server, for the calls it makes to itself. |

Rust 1.88 or later. Apache-2.0.
