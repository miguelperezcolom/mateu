//! From a request to its answer. See DESIGN.md for the map.

pub(crate) mod access;
mod app;
pub(crate) mod build;
pub(crate) mod drawing;
mod errors;
pub(crate) mod expression;
pub(crate) mod fields;
pub(crate) mod forms;
pub(crate) mod header;
pub(crate) mod increment;
pub(crate) mod naming;
pub(crate) mod parts;
pub mod registry;
pub(crate) mod request;
pub(crate) mod routes;
pub(crate) mod rows;
pub(crate) mod seals;
pub(crate) mod state;
pub(crate) mod sync;
pub(crate) mod validation;
pub(crate) mod view;

use crate::context::RequestContext;
use crate::effect::{ActionError, Forbidden, UserError};
use crate::meta::TypeMeta;
use crate::{Model, definitions, listing, wizard};
use increment::Increment;
use registry::Registry;
use request::{Exchange, Rq};
use routes::{Route, Routes};
use seals::Sealer;
use serde_json::Value;
use std::sync::Arc;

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
pub struct Mateu(Arc<Parts>);

struct Parts {
    registry: Registry,
    routes: Routes,
    sealer: Sealer,
    translate: Option<Box<Translate>>,
    show: Option<Box<Show>>,
    log: Box<Log>,
    detailed_errors: bool,
    http: crate::http::HttpOptions,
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
    show: Option<Box<Show>>,
    log: Option<Box<Log>>,
    detailed_errors: Option<bool>,
    http: crate::http::HttpOptions,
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
    /// The texts of the screens in the user's language; `None` leaves the text as it is.
    pub fn translator(mut self, translate: impl Fn(&str, &RequestContext) -> Option<String> + Send + Sync + 'static) -> Self {
        self.translate = Some(Box::new(translate));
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
    pub fn http(mut self, options: crate::http::HttpOptions) -> Self {
        self.http = options;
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
            if let Some(problem) = validation::unreadable_pattern(page) {
                return Err(BuildError(problem));
            }
        }
        let env = |name: &str| std::env::var(name).ok();
        Ok(Mateu(Arc::new(Parts {
            registry,
            routes,
            sealer: Sealer::new(self.secret.or_else(|| env("MATEU_UPLOADS_SECRET"))),
            translate: self.translate,
            show: self.show,
            log: self.log.unwrap_or_else(|| Box::new(|line| eprintln!("[mateu] {line}"))),
            detailed_errors: self.detailed_errors.unwrap_or_else(|| env("MATEU_ERRORS_DETAILED").is_some_and(|v| v.eq_ignore_ascii_case("true"))),
            http: self.http,
        })))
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
    pub(crate) fn sealer(&self) -> &Sealer {
        &self.0.sealer
    }
    pub(crate) fn http_options(&self) -> &crate::http::HttpOptions {
        &self.0.http
    }
    pub(crate) fn log(&self, line: &str) {
        (self.0.log)(line);
    }
    pub(crate) fn shows_errors(&self) -> bool {
        self.0.detailed_errors
    }
    pub(crate) fn translate(&self, text: &str, request: &RequestContext) -> String {
        self.0.translate.as_ref().and_then(|t| t(text, request)).unwrap_or_else(|| text.into())
    }
    pub(crate) fn shows(&self, flag: Option<&str>) -> bool {
        let Some(flag) = build::said(flag).map(str::trim) else { return true };
        let (wanted, flag) = flag.strip_prefix('!').map_or((true, flag), |flag| (false, flag.trim()));
        self.0.show.as_ref().and_then(|show| show(flag)).unwrap_or(true) == wanted
    }

    /// The answer to the body of a request, as JSON. Only a refusal is an error: any other failure is an answer the
    /// user reads.
    pub async fn answer(&self, body: &Value, request: &RequestContext) -> Result<Value, Forbidden> {
        let rq = Rq::read(body);
        match errors::caught(self.handle(&rq, request)).await {
            Ok(increment) => Ok(increment.wire()),
            Err(error) => match error.find::<Forbidden>() {
                Some(refused) => {
                    self.log(&format!("Refused: {refused} [ref {}]", request.correlation_id));
                    Err(refused.clone())
                }
                None => Ok(errors::increment(self, &error, &rq.action_id, &request.correlation_id).wire()),
            },
        }
    }

    async fn handle(&self, rq: &Rq, request: &RequestContext) -> Result<Increment, ActionError> {
        let page = Exchange { mateu: self, request, rq }.of_the_page();
        let rq = page.as_ref().unwrap_or(rq);
        let exchange = Exchange { mateu: self, request, rq };
        if access::has_unsafe_segments(&rq.route) || rq.consumed_route.as_deref().is_some_and(access::has_unsafe_segments) {
            return Err(Forbidden("route with a dot segment or a backslash".into()).into());
        }
        exchange.ensure_open_route(&rq.route)?;
        Ok(exchange.located(self.answer_of(exchange).await?))
    }

    async fn answer_of(&self, exchange: Exchange<'_>) -> Result<Increment, ActionError> {
        let Exchange { request, rq, .. } = exchange;
        if let Some(answer) = exchange.master() {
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
        if let Some(answer) = definitions::before(exchange).await? {
            return Ok(answer);
        }
        let Some(page) = exchange.routed().or_else(|| self.registry().resolve(rq.server_side_type.as_deref(), &rq.route)) else {
            return Err(UserError::new(format!("Route not found: {}", rq.route)).into());
        };
        access::ensure_may_open(request.identity.as_ref(), page)?;
        if let Some(answer) = wizard::for_type(exchange, page).await? {
            return Ok(answer);
        }
        exchange.page(page).await
    }

    /// The answer that tells the user about an error.
    pub fn error(&self, error: ActionError, action_id: &str, reference: &str) -> Value {
        errors::increment(self, &error, action_id, reference).wire()
    }
}
