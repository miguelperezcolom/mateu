//! From a request to its answer. See DESIGN.md for the map.

pub(crate) mod access;
mod actions;
pub(crate) mod app;
pub(crate) mod build;
pub(crate) mod confirmed;
pub(crate) mod dev;
pub(crate) mod drawing;
pub(crate) mod errors;
pub(crate) mod expression;
pub(crate) mod fields;
pub(crate) mod forms;
pub(crate) mod header;
pub(crate) mod increment;
pub(crate) mod live;
pub(crate) mod naming;
pub(crate) mod once;
pub(crate) mod parts;
mod phones;
pub(crate) mod reach;
pub mod registry;
pub(crate) mod request;
pub(crate) mod routes;
pub(crate) mod rows;
mod same_rows;
pub(crate) mod seals;
pub(crate) mod shell;
pub(crate) mod state;
pub(crate) mod sync;
pub(crate) mod timer;
pub(crate) mod validation;
pub(crate) mod view;
mod views;
pub(crate) mod way;

use crate::context::RequestContext;
use crate::document::Documents;
use crate::effect::Frame;
use crate::effect::{ActionError, Forbidden, UserError};
use crate::export::{CsvExporter, ExportFormat, ListingExporter};
use crate::idempotency::{IdempotencyStore, InMemoryKeys};
use crate::inbox::{InMemoryInbox, InboxStore};
use crate::live::{Change, InMemoryPresence, Live, PresenceStore};
use crate::meta::TypeMeta;
use crate::push::{ExpoPush, Push};
use crate::saved_views::{InMemorySavedViews, SavedViewStore};
use crate::step_up::{StepUpProvider, Totp, TotpSecrets};
use crate::uploads::FileStorage;
use crate::{Model, collection, definitions, editable, listing, wizard};
use confirmed::{Confirmed, StepUps, Unconfirmed};
use increment::Increment;
use increment::Streamed;
use live::Followed;
use once::{Answered, Once};
use registry::Registry;
use request::{Exchange, Rq};
use routes::{Route, Routes};
use seals::Sealer;
use serde_json::Value;
use std::collections::HashSet;
use std::sync::atomic::AtomicU64;
use std::sync::{Arc, Mutex, OnceLock, PoisonError};

type SlotText = dyn Fn(&str, &RequestContext) -> Option<String> + Send + Sync;
type Translate = dyn Fn(&str, &RequestContext) -> Option<String> + Send + Sync;
type Show = dyn Fn(&str) -> Option<bool> + Send + Sync;
type Log = dyn Fn(&str) + Send + Sync;

/// Why the pages cannot be served.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct BuildError(pub String);
impl std::fmt::Display for BuildError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(&self.0)
    }
}
impl std::error::Error for BuildError {}

/// The screens of an application, ready to be served. Cloning it is cheap.
#[derive(Clone)]
pub struct Mateu(Arc<Parts>, Arc<definitions::Definitions>);

struct Parts {
    registry: Registry,
    routes: Routes,
    sealer: Sealer,
    translate: Option<Box<Translate>>,
    slot_text: Option<Box<SlotText>>,
    show: Option<Box<Show>>,
    log: Box<Log>,
    detailed_errors: bool,
    http: crate::http::HttpOptions,
    renderer: Option<crate::http::Renderer>,
    inbox: Box<dyn InboxStore>,
    uploads: crate::http::Uploads,
    keys: Box<dyn IdempotencyStore>,
    live: Live,
    presence: Box<dyn PresenceStore>,
    exporters: Vec<Box<dyn ListingExporter>>,
    documents: Documents,
    /// None: they stay in the browser.
    saved_views: Option<Box<dyn SavedViewStore>>,
    push: Option<Push>,
    step_ups: StepUps,
    dev: Option<dev::Dev>,
    /// When the ones that went silent were last taken out, in seconds.
    swept: AtomicU64,
    /// The texts already said to be missing, and the other things said once.
    missing: Mutex<HashSet<String>>,
}

impl std::fmt::Debug for Mateu {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("Mateu").field("registry", &self.0.registry).finish_non_exhaustive()
    }
}

#[derive(Default)]
pub struct MateuBuilder {
    pages: Vec<&'static TypeMeta>,
    routes: Vec<Route>,
    secret: Option<String>,
    translate: Option<Box<Translate>>,
    slot_text: Option<Box<SlotText>>,
    show: Option<Box<Show>>,
    log: Option<Box<Log>>,
    detailed_errors: Option<bool>,
    http: crate::http::HttpOptions,
    definitions: definitions::Options,
    inbox: Option<Box<dyn InboxStore>>,
    storages: Vec<Box<dyn FileStorage>>,
    keys: Option<Box<dyn IdempotencyStore>>,
    live: Live,
    presence: Option<Box<dyn PresenceStore>>,
    exporters: Vec<Box<dyn ListingExporter>>,
    saved_views: Option<Box<dyn SavedViewStore>>,
    views_in_browser: Option<bool>,
    push: Option<Push>,
    expo_push: Option<bool>,
    step_ups: Vec<Box<dyn StepUpProvider>>,
    step_up_secret: Option<String>,
    live_reload: Option<bool>,
}

impl MateuBuilder {
    pub fn page<T: Model>(mut self) -> Self {
        self.pages.push(T::describe());
        self
    }
    /// A route whose screen does not say it, or that has others as its tabs. Its screens need no `page`.
    pub fn route(mut self, route: Route) -> Self {
        self.routes.push(route);
        self
    }
    /// The texts of the screens in the user's language; `None` leaves the text as it is. The `type: Translations` files
    /// of the definitions need none: they are read before and after it.
    pub fn translator(mut self, translate: impl Fn(&str, &RequestContext) -> Option<String> + Send + Sync + 'static) -> Self {
        self.translate = Some(Box::new(translate));
        self
    }
    /// Resolve a managed text slot locally by key. Return None to use its translated fallback.
    /// This runs during rendering, so read from memory rather than doing blocking I/O.
    pub fn content_slot_text(mut self, resolve: impl Fn(&str, &RequestContext) -> Option<String> + Send + Sync + 'static) -> Self {
        self.slot_text = Some(Box::new(resolve));
        self
    }
    /// Whether a flag named by `show` is on. What no flag answers for is shown.
    pub fn flags(mut self, show: impl Fn(&str) -> Option<bool> + Send + Sync + 'static) -> Self {
        self.show = Some(Box::new(show));
        self
    }
    /// What signs the values the browser keeps for the server. Several instances must share it; without it,
    /// `MATEU_UPLOADS_SECRET`, and without that a new one each time the process starts.
    pub fn secret(mut self, secret: impl Into<String>) -> Self {
        self.secret = Some(secret.into());
        self
    }
    /// Where the errors go: standard error, unless told otherwise.
    pub fn log(mut self, log: impl Fn(&str) + Send + Sync + 'static) -> Self {
        self.log = Some(Box::new(log));
        self
    }
    /// Shows the user the text of unexpected errors: for development only (`MATEU_ERRORS_DETAILED`).
    pub fn detailed_errors(mut self, detailed: bool) -> Self {
        self.detailed_errors = Some(detailed);
        self
    }
    /// Where the messages for the inbox of each user are kept: in memory, unless told otherwise.
    pub fn inbox_store(mut self, store: impl InboxStore + 'static) -> Self {
        self.inbox = Some(Box::new(store));
        self
    }
    /// Where the files of the `file_upload` fields go. With several, a field names its own.
    pub fn file_storage(mut self, store: impl FileStorage + 'static) -> Self {
        self.storages.push(Box::new(store));
        self
    }
    /// Where the `Idempotency-Key`s already used are kept: in the memory of the process if it is not said.
    pub fn idempotency_store(mut self, store: impl IdempotencyStore + 'static) -> Self {
        self.keys = Some(Box::new(store));
        self
    }
    /// What tells the open sessions of an application with `app(…, live_updates = true)` that something changed: keep a clone.
    pub fn live(mut self, live: Live) -> Self {
        self.live = live;
        self
    }
    /// Where it is kept who has each record open, with `app(…, presence = true)`: in memory if it is not said.
    pub fn presence_store(mut self, store: impl PresenceStore + 'static) -> Self {
        self.presence = Some(Box::new(store));
        self
    }
    /// Who writes the lists as files of a format: for Excel and PDF there is nobody else.
    pub fn exporter(mut self, exporter: impl ListingExporter + 'static) -> Self {
        self.exporters.push(Box::new(exporter));
        self
    }
    /// Where the searches each user keeps of a list are: in the memory of the process if it is not said.
    pub fn saved_view_store(mut self, store: impl SavedViewStore + 'static) -> Self {
        self.saved_views = Some(Box::new(store));
        self
    }
    /// Leaves the saved views in the browser of each user (`MATEU_SAVED_VIEWS_STORAGE=browser`), as for who has no name.
    pub fn saved_views_in_browser(mut self, in_browser: bool) -> Self {
        self.views_in_browser = Some(in_browser);
        self
    }
    /// What sends messages to the phones of the users.
    pub fn push(mut self, push: Push) -> Self {
        self.push = Some(push);
        self
    }
    /// Sends them with Expo's service, called with the `fetcher` (`MATEU_PUSH_EXPO_ENABLED`, `MATEU_PUSH_EXPO_URL`,
    /// `MATEU_PUSH_EXPO_ACCESS_TOKEN`). One given to `push` comes before.
    pub fn expo_push(mut self, on: bool) -> Self {
        self.expo_push = Some(on);
        self
    }
    /// A way for the users to confirm who they are before an action with `step_up`. The first one is for those that name none.
    pub fn step_up_provider(mut self, provider: impl StepUpProvider + 'static) -> Self {
        self.step_ups.push(Box::new(provider));
        self
    }
    /// They confirm it with the code of an authenticator app.
    pub fn totp_secrets(self, secrets: impl TotpSecrets + 'static) -> Self {
        self.step_up_provider(Totp::new(secrets))
    }
    /// What signs the proofs (`MATEU_STEP_UP_SECRET`). Several instances must share it; without it, a new one each time the
    /// process starts.
    pub fn step_up_secret(mut self, secret: impl Into<String>) -> Self {
        self.step_up_secret = Some(secret.into());
        self
    }
    /// While the application is being written (`MATEU_DEV=true`): the definitions are read again when their files change, and
    /// the open browsers draw again. Never in production: anybody can make them draw.
    pub fn live_reload(mut self, on: bool) -> Self {
        self.live_reload = Some(on);
        self
    }
    pub fn http(mut self, options: crate::http::HttpOptions) -> Self {
        self.http = options;
        self
    }

    /// The folder with the pages, routes and sources written in YAML (`MATEU_SPECS_DIR`). It is read once, here.
    pub fn definitions(mut self, folder: impl Into<std::path::PathBuf>) -> Self {
        self.definitions.folder = Some(folder.into());
        self
    }
    /// The environment whose file says where the sources are (`MATEU_ENVIRONMENT`).
    pub fn environment(mut self, name: impl Into<String>) -> Self {
        self.definitions.environment = Some(name.into());
        self
    }
    /// The address of this server, for the calls it makes to itself (`MATEU_SELF_BASE_URL`): `http://localhost:8080`.
    pub fn self_base_url(mut self, url: impl Into<String>) -> Self {
        self.definitions.self_base_url = Some(url.into());
        self
    }
    /// The values of `${secret.X}`; what it does not know is read from `MATEU_SECRET_X`. The browser never gets them.
    pub fn secrets(mut self, secrets: impl Fn(&str) -> Option<String> + Send + Sync + 'static) -> Self {
        self.definitions.secrets = Some(Box::new(secrets));
        self
    }
    /// What makes the calls of the sources with `proxy: true`, with the HTTP client of your choice. It must not follow
    /// redirects: the headers may carry secrets.
    pub fn fetcher<F>(mut self, fetcher: impl Fn(definitions::Fetch) -> F + Send + Sync + 'static) -> Self
    where
        F: Future<Output = Result<definitions::Fetched, String>> + Send + 'static,
    {
        self.definitions.fetcher = Some(Arc::new(move |fetch| Box::pin(fetcher(fetch))));
        self
    }

    /// An entry of the catalogue of REST sources, which the screens name (`rest_options = "countries"`). One with the same
    /// name in `sources.yaml` takes its place.
    pub fn rest_source(mut self, source: crate::rest::RestSource) -> Self {
        self.definitions.sources.push(source);
        self
    }

    pub fn build(self) -> Result<Mateu, BuildError> {
        let (mut registry, mut routes) = (Registry::default(), Routes::default());
        self.routes.into_iter().try_for_each(|route| routes.add(route, None))?;
        if let Some(parent) = routes.missing_parent() {
            return Err(BuildError(format!("no route is /{parent}, and others are under it")));
        }
        for page in self.pages.into_iter().chain(routes.screens()) {
            registry.register(page)?;
            registry.learn(page)?;
        }
        registry.told_apart()?;
        let presence = self.presence.unwrap_or_else(|| Box::<InMemoryPresence>::default());
        let live = self.live.clone();
        presence.on_change(Arc::new(move |scope, record| live.tell(Change::Presence { scope: scope.into(), record: record.into() })));
        let uploads = crate::http::Uploads::new(self.storages)?;
        for page in registry.types() {
            let lost = |storage: Option<&str>| !uploads.knows(storage);
            if let Some(field) = page.fields.iter().find(|f| f.file_upload.as_ref().is_some_and(|file| lost(file.storage.as_deref()))) {
                return Err(BuildError(format!("{}.{}: no file storage has that name: give it to `file_storage`", page.name, field.id)));
            }
        }
        let mut exporters = self.exporters;
        for format in ExportFormat::ALL {
            if exporters.iter().filter(|e| e.format() == format).count() > 1 {
                return Err(BuildError(format!("two exporters write {format:?}")));
            }
        }
        exporters.push(Box::new(CsvExporter));
        let env = |name: &str| std::env::var(name).ok();
        let log = self.log.unwrap_or_else(|| Box::new(|line| eprintln!("[mateu] {line}")));
        for page in registry.types() {
            page.fields.iter().filter(|f| f.participates_in_host_save).for_each(|f| {
                log(&format!(
                    "{}.{}: participates_in_host_save does nothing here: the list saves its own changes, and not when its page is saved",
                    page.name, f.id
                ));
            });
        }
        // A field's name changes on the wire (`birth_date` is `birthDate`), and an expression that names it as the
        // code does silently never holds: said once, at the start, with the name it should have.
        for page in registry.types() {
            for (written, shown, expression) in naming::misnamed(page) {
                log(&format!("{}: an expression names state.{written}, which the screen does not have; write state.{shown}: {expression}", page.name));
            }
        }
        let set = |name: &str| env(name).filter(|v| !v.trim().is_empty());
        let expo =
            self.expo_push.unwrap_or_else(|| set("MATEU_PUSH_EXPO_ENABLED").is_some_and(|v| matches!(v.trim().to_lowercase().as_str(), "true" | "1" | "yes")));
        let push = match self.push {
            None if expo => {
                let fetcher = self.definitions.fetcher.clone();
                let fetcher = fetcher.ok_or_else(|| BuildError("Expo's push service is on, and nothing makes the calls: set MateuBuilder::fetcher".into()))?;
                let mut expo = ExpoPush::over(fetcher).url(set("MATEU_PUSH_EXPO_URL").unwrap_or_else(|| ExpoPush::URL.into()));
                if let Some(token) = set("MATEU_PUSH_EXPO_ACCESS_TOKEN") {
                    expo = expo.access_token(token);
                }
                Some(Push::new(expo))
            }
            own => own,
        };
        let definitions = Arc::new(definitions::Definitions::load(Arc::new(self.definitions), &registry, &*log)?);
        definitions.ensure_can_wait(&registry)?;
        let methods: Vec<_> = self.step_ups.iter().map(|p| p.method().to_string()).collect();
        if let Some(twice) = methods.iter().enumerate().find_map(|(n, m)| methods[..n].contains(m).then_some(m)) {
            return Err(BuildError(format!("two StepUpProviders are called '{twice}'")));
        }
        let step_up_secret = self.step_up_secret.filter(|s| !s.trim().is_empty()).or_else(|| set("MATEU_STEP_UP_SECRET"));
        if step_up_secret.is_none() && !self.step_ups.is_empty() {
            log("MATEU_STEP_UP_SECRET is not set: what confirms the users is signed with a key of this process. Several instances must share one");
        }
        let of_the_env = || env("MATEU_SAVED_VIEWS_STORAGE").is_some_and(|v| v.trim().eq_ignore_ascii_case("browser"));
        let in_browser = self.views_in_browser.unwrap_or_else(of_the_env);
        let saved_views = (!in_browser).then(|| self.saved_views.unwrap_or_else(|| Box::<InMemorySavedViews>::default()));
        let ui = self.http.ui.clone().or_else(|| env("MATEU_UI").filter(|v| !v.trim().is_empty()).map(Into::into));
        let renderer = ui.map(|at| crate::http::Renderer::at(&at).map_err(|why| BuildError(format!("the web renderer at {}: {why}", at.display()))));
        let dev = self.live_reload.unwrap_or_else(|| set("MATEU_DEV").is_some_and(|v| matches!(v.trim().to_lowercase().as_str(), "true" | "1")));
        let watched = definitions.folder.clone().filter(|_| dev);
        if dev {
            let folder = watched.as_ref().map(|f| format!("{} is watched and ", f.display())).unwrap_or_default();
            log(&format!("DEVELOPMENT MODE IS ON: {folder}{} and {} are served. Never in production", dev::EVENTS, dev::RELOAD));
        }
        let parts = Arc::new(Parts {
            renderer: renderer.transpose()?,
            dev: dev.then(|| dev::Dev::new(definitions.clone())),
            registry,
            routes,
            sealer: Sealer::new(self.secret.or_else(|| env("MATEU_UPLOADS_SECRET"))),
            translate: self.translate,
            slot_text: self.slot_text,
            show: self.show,
            log,
            detailed_errors: self.detailed_errors.unwrap_or_else(|| env("MATEU_ERRORS_DETAILED").is_some_and(|v| v.eq_ignore_ascii_case("true"))),
            http: self.http,
            uploads,
            live: self.live,
            presence,
            exporters,
            documents: Documents::default(),
            saved_views,
            push,
            step_ups: StepUps::new(self.step_ups, step_up_secret),
            swept: AtomicU64::new(0),
            keys: self.keys.unwrap_or_else(|| Box::<InMemoryKeys>::default()),
            inbox: self.inbox.unwrap_or_else(|| Box::<InMemoryInbox>::default()),
            missing: Mutex::default(),
        });
        if let Some(folder) = watched {
            dev::watch(Arc::downgrade(&parts), folder);
        }
        let mateu = Mateu(parts, definitions);
        mateu.warn_of_declared_actions();
        Ok(mateu)
    }
}

impl Mateu {
    #[allow(clippy::new_ret_no_self)]
    pub fn new() -> MateuBuilder {
        MateuBuilder::default()
    }

    pub fn registry(&self) -> &Registry {
        &self.0.registry
    }
    pub(crate) fn routes(&self) -> &Routes {
        &self.0.routes
    }
    pub(crate) fn definitions(&self) -> &definitions::Definitions {
        &self.1
    }
    pub(crate) fn inbox(&self) -> &dyn InboxStore {
        &*self.0.inbox
    }
    pub(crate) fn uploads(&self) -> &crate::http::Uploads {
        &self.0.uploads
    }
    pub(crate) fn live(&self) -> &Live {
        &self.0.live
    }
    pub(crate) fn presence(&self) -> &dyn PresenceStore {
        &*self.0.presence
    }
    /// The application's comes before Mateu's.
    pub(crate) fn exporter(&self, format: ExportFormat) -> Option<&dyn ListingExporter> {
        self.0.exporters.iter().find(|e| e.format() == format).map(|e| &**e)
    }
    pub(crate) fn documents(&self) -> &Documents {
        &self.0.documents
    }
    pub(crate) fn saved_views(&self) -> Option<&dyn SavedViewStore> {
        self.0.saved_views.as_deref()
    }
    pub(crate) fn push(&self) -> Option<&Push> {
        self.0.push.as_ref()
    }
    pub(crate) fn step_ups(&self) -> &StepUps {
        &self.0.step_ups
    }
    pub(crate) fn swept(&self) -> &AtomicU64 {
        &self.0.swept
    }
    pub(crate) fn sealer(&self) -> &Sealer {
        &self.0.sealer
    }
    pub(crate) fn renderer(&self) -> Option<&crate::http::Renderer> {
        self.0.renderer.as_ref()
    }
    /// The title of the application and the colours it opens in.
    pub(crate) fn window(&self, request: &RequestContext) -> (String, Option<String>) {
        let scheme = |name: Option<&str>| app::one_of(name, &["light", "dark"]);
        if let Some(page) = self.registry().app() {
            let options = page.app.as_ref();
            let title = options.and_then(|a| a.title.clone()).unwrap_or_else(|| naming::humanize(page.name));
            return (self.translate(&title, request), scheme(options.and_then(|a| a.default_color_scheme.as_deref())));
        }
        let shell = self.definitions().specs.page_of("").map(|p| &p.layout).filter(|l| l["type"] == "AppShell");
        let of = |name: &str| shell.and_then(|s| s[name].as_str());
        (self.translate(of("title").unwrap_or("Mateu"), request), scheme(of("defaultColorScheme")))
    }
    pub(crate) fn http_options(&self) -> &crate::http::HttpOptions {
        &self.0.http
    }
    /// One line each time: what a request says cannot look like another one.
    pub(crate) fn log(&self, line: &str) {
        (self.0.log)(&line.replace('\r', "\\r").replace('\n', "\\n"));
    }
    pub(crate) fn shows_errors(&self) -> bool {
        self.0.detailed_errors
    }
    pub(crate) fn translate(&self, text: &str, request: &RequestContext) -> String {
        let mut text = self.interpolate(text, request);
        if let Some(own) = self.0.translate.as_ref().and_then(|t| t(&text, request)) {
            text = self.interpolate(&own, request);
        }
        self.definitions().specs.translations.message(&text, request.locale.as_deref()).map(String::from).unwrap_or(text)
    }
    /// What the application tells the user: it can name a text, and what is said with values in it is as it is.
    pub(crate) fn told(&self, text: &str, request: &RequestContext) -> String {
        let is_only_a_text = !text.contains("${") || crate::definitions::names_a_text(text);
        if is_only_a_text { self.translate(text, request) } else { text.into() }
    }
    /// The log, once for each `key`: what is said on every request of a page is not said a thousand times.
    pub(crate) fn warn_once(&self, key: &str, line: &str) {
        const MOST: usize = 1000;
        let mut said = self.0.missing.lock().unwrap_or_else(PoisonError::into_inner);
        if said.len() < MOST && said.insert(key.into()) {
            self.log(line);
        }
    }
    /// `text` with its `${i18n.key}` in the user's language.
    pub(crate) fn interpolate(&self, text: &str, request: &RequestContext) -> String {
        // The browser says the language: what is remembered of it has an end.
        const MOST: usize = 1000;
        if !text.contains("i18n.") {
            return text.into();
        }
        let locale = request.locale.as_deref();
        self.definitions().specs.translations.interpolate(text, locale, &mut |key| {
            let mut missing = self.0.missing.lock().unwrap_or_else(PoisonError::into_inner);
            if missing.len() < MOST && missing.insert(format!("{}#{key}", locale.unwrap_or_default())) {
                self.log(&format!("No translation of '{key}' for '{}': the key is shown", locale.unwrap_or_default()));
            }
        })
    }
    pub(crate) fn shows(&self, flag: Option<&str>) -> bool {
        let Some(flag) = build::said(flag).map(str::trim) else { return true };
        let (wanted, flag) = flag.strip_prefix('!').map_or((true, flag), |flag| (false, flag.trim()));
        self.0.show.as_ref().and_then(|show| show(flag)).unwrap_or(true) == wanted
    }

    /// The answer to the body of a request, as JSON. Only a refusal is an error: any other failure is an answer the
    /// user reads.
    pub async fn answer(&self, body: &Value, request: &RequestContext) -> Result<Value, Forbidden> {
        self.answered(body, request, &OnceLock::new(), None).await
    }

    /// `streaming`: where the streams of the actions go, for a caller that sends them on; without it they are run to
    /// their end and answered with the rest.
    pub(crate) async fn answered(
        &self,
        body: &Value,
        request: &RequestContext,
        followed: &OnceLock<Followed>,
        streaming: Option<&OnceLock<Vec<Streamed>>>,
    ) -> Result<Value, Forbidden> {
        self.as_it_is_now().answered_so(body, request, followed, streaming).await
    }

    /// One answer of an action's stream as the browser gets it.
    pub(crate) async fn frame(&self, rq: &Rq, request: &RequestContext, frame: Result<Frame, ActionError>) -> Increment {
        let request = &rq.told(request);
        let (once, confirmed, followed) = (Once::new(&*self.0.keys, rq, request), Confirmed::new(rq), OnceLock::new());
        let exchange = Exchange { mateu: self, request, rq, kept: &access::NOTHING, once: &once, confirmed: &confirmed, followed: &followed };
        let drawn = match frame {
            Ok(frame) => errors::caught(exchange.frame(frame)).await,
            Err(why) => Err(why),
        };
        let mut answer = drawn.unwrap_or_else(|why| errors::increment(self, &why, &rq.action_id, request));
        self.uploads().open_the_fields(self.sealer(), request, &mut answer);
        self.name_the_actions(&mut answer);
        answer
    }

    async fn answered_so(
        &self,
        body: &Value,
        request: &RequestContext,
        followed: &OnceLock<Followed>,
        streaming: Option<&OnceLock<Vec<Streamed>>>,
    ) -> Result<Value, Forbidden> {
        let rq = Rq::read(body);
        let request = &rq.told(request);
        let once = Once::new(&*self.0.keys, &rq, request);
        let confirmed = Confirmed::new(&rq);
        let answer = match errors::caught(self.handle(&rq, request, (&once, &confirmed), followed)).await {
            Ok(mut increment) => {
                let streams = std::mem::take(&mut increment.streams);
                match streaming {
                    Some(streaming) => {
                        let _ = streaming.set(streams);
                    }
                    None => {
                        for streamed in streams {
                            let Some(mut answers) = streamed.take() else { continue };
                            while let Some(frame) = answers.next().await {
                                increment = increment.and(self.frame(&streamed.rq, request, frame).await);
                            }
                        }
                    }
                }
                Ok(increment.wire())
            }
            Err(ActionError(error)) if error.is::<Answered>() => return Ok(error.downcast::<Answered>().map(|a| a.0).unwrap_or_default()),
            Err(ActionError(error)) if error.is::<Unconfirmed>() => {
                Ok(error.downcast::<Unconfirmed>().map(|u| u.answer(&rq.initiator).wire()).unwrap_or_default())
            }
            Err(error) => match error.find::<Forbidden>() {
                Some(refused) => {
                    self.log(&format!("Refused: {refused} [ref {}]", request.correlation_id));
                    Err(refused.clone())
                }
                None => Ok(errors::increment(self, &error, &rq.action_id, request).wire()),
            },
        };
        if let Err(why) = once.finish(answer.as_ref().ok()).await {
            errors::logged(self, &why, &rq.action_id, &request.correlation_id);
        }
        answer
    }

    async fn handle(
        &self,
        rq: &Rq,
        request: &RequestContext,
        (once, confirmed): (&Once<'_>, &Confirmed),
        followed: &OnceLock<Followed>,
    ) -> Result<Increment, ActionError> {
        let exchange = Exchange { mateu: self, request, rq, kept: &access::NOTHING, once, confirmed, followed };
        if rq.action_id == confirmed::VERIFY {
            return exchange.verified().await;
        }
        let page = exchange.of_the_page();
        let rq = page.as_ref().unwrap_or(rq);
        let exchange = Exchange { rq, ..exchange };
        if access::has_unsafe_segments(&rq.route) || rq.consumed_route.as_deref().is_some_and(access::has_unsafe_segments) {
            return Err(Forbidden("route with a dot segment or a backslash".into()).into());
        }
        let routed = definitions::routed(exchange)?;
        let exchange = Exchange { rq: routed.as_ref().unwrap_or(rq), ..exchange };
        let kept = definitions::kept(exchange);
        let exchange = Exchange { kept: &kept, ..exchange };
        exchange.ensure_open_route(&exchange.rq.route)?;
        exchange.ensure_open_pages()?;
        let answer = self.dispatch(exchange).await?;
        let mut answer = exchange.located(definitions::finished(exchange, answer));
        self.uploads().open_the_fields(self.sealer(), request, &mut answer);
        let mut answer = exchange.kept_messages(answer).await;
        self.name_the_actions(&mut answer);
        Ok(answer)
    }

    async fn dispatch(&self, exchange: Exchange<'_>) -> Result<Increment, ActionError> {
        let rq = exchange.rq;
        if let Some(answer) = exchange.master() {
            return Ok(answer);
        }
        if let Some(answer) = exchange.asked_by_the_shell().await? {
            return Ok(answer);
        }
        if let Some(answer) = exchange.asked_by_a_phone().await? {
            return Ok(answer);
        }
        if let Some(answer) = exchange.saved_views().await? {
            return Ok(answer);
        }
        if let Some(answer) = exchange.followed_by_the_shell().await? {
            return Ok(answer);
        }
        if let Some(answer) = exchange.app()? {
            return Ok(answer);
        }
        if let Some(answer) = exchange.level().await? {
            return Ok(answer);
        }
        if let Some(answer) = listing::before(exchange).await? {
            return Ok(answer);
        }
        if let Some(answer) = editable::before(exchange).await? {
            return Ok(answer);
        }
        if let Some(answer) = definitions::before(exchange).await? {
            return Ok(answer);
        }
        let Some(page) = exchange.routed().or_else(|| self.registry().resolve(rq.server_side_type.as_deref(), &rq.route)) else {
            return Err(UserError::new(format!("Route not found: {}", rq.route)).into());
        };
        access::ensure_may_open(exchange.who(), page)?;
        if let Some(answer) = wizard::for_type(exchange, page).await? {
            return Ok(answer);
        }
        if let Some(answer) = collection::for_type(exchange, page).await? {
            return Ok(answer);
        }
        exchange.page(page).await
    }

    /// The answer that tells the user about an error.
    pub fn error(&self, error: ActionError, action_id: &str, reference: &str) -> Value {
        errors::increment(self, &error, action_id, &RequestContext { correlation_id: reference.into(), ..RequestContext::default() }).wire()
    }
}
