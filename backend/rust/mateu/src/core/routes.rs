//! Routes written in code: which screen each opens, for whom, and which are the tabs of the screen above.

use super::BuildError;
use super::access;
use super::increment::Increment;
use super::reach::within;
use super::registry::normalize_route;
use super::request::Exchange;
use super::way::{self, Level, Stop, parameters_of, path_of, segment_label};
use crate::Model;
use crate::component::Json;
use crate::effect::{ActionError, Forbidden};
use crate::meta::{Describe, Gate, TypeMeta};
use serde_json::json;

/// A route, and the ones under it: the children of an `app` are its tabs.
///
/// ```
/// use mateu::{Mateu, Route, prelude::*};
///
/// #[model(app(title = "Customer", variant = "TABS"))]
/// #[derive(Default)]
/// struct Customer {
///     customer_id: Option<String>,
/// }
/// #[model(title = "Notes")]
/// #[derive(Default)]
/// struct Notes {
///     customer_id: Option<String>,
///     text: String,
/// }
///
/// let customer = Route::to::<Customer>("customers/:customerId").child(Route::to::<Notes>("notes"));
/// let mateu = Mateu::new().route(customer).build().unwrap();
/// ```
#[derive(Debug, Clone)]
pub struct Route {
    path: String,
    view: Describe,
    parent: Option<String>,
    children: Vec<Route>,
    default_child: Option<String>,
    show: Option<String>,
    title: Option<String>,
    kind: Option<String>,
    own_level: bool,
    eyes_only: Option<Gate>,
}

impl Route {
    /// `path` with its parameters as `:name`; under another route, from it on.
    pub fn to<T: Model>(path: impl Into<String>) -> Self {
        Self {
            path: path.into(),
            view: T::describe,
            parent: None,
            children: vec![],
            default_child: None,
            show: None,
            title: None,
            kind: None,
            own_level: false,
            eyes_only: None,
        }
    }
    pub fn child(mut self, child: Route) -> Self {
        self.children.push(child);
        self
    }
    /// The whole route of the screen this one is a tab of, for one that is not written inside it.
    pub fn under(mut self, parent: impl Into<String>) -> Self {
        self.parent = Some(parent.into());
        self
    }
    /// The tab that opens when the route names none: the first one, unless told otherwise.
    pub fn default_child(mut self, path: impl Into<String>) -> Self {
        self.default_child = Some(path.into());
        self
    }
    /// A flag that has to be on for the tab to be offered; with `!` before, off. Its route is answered all the same.
    pub fn show(mut self, flag: impl Into<String>) -> Self {
        self.show = Some(flag.into());
        self
    }
    /// How the level is called in the trail of levels.
    pub fn title(mut self, title: impl Into<String>) -> Self {
        self.title = Some(title.into());
        self
    }
    /// `record` or `collection`, when the route's last part does not say it.
    pub fn kind(mut self, kind: impl Into<String>) -> Self {
        self.kind = Some(kind.into());
        self
    }
    /// A page of its own, not a tab of the screen above.
    pub fn own_level(mut self) -> Self {
        self.own_level = true;
        self
    }
    /// Who may open it and what is under it.
    pub fn eyes_only(mut self, gate: Gate) -> Self {
        self.eyes_only = Some(gate);
        self
    }

    pub(crate) fn meta(&self) -> &'static TypeMeta {
        (self.view)()
    }
    fn last(&self) -> &str {
        self.path.rsplit('/').next().unwrap_or_default()
    }
    fn is_app(&self) -> bool {
        self.meta().app.is_some()
    }
    pub(crate) fn said_title(&self) -> Option<&str> {
        self.title.as_deref()
    }
}

impl Stop for Route {
    fn pattern(&self) -> &str {
        &self.path
    }
    fn parent(&self) -> Option<&str> {
        self.parent.as_deref()
    }
    fn kind(&self) -> Option<&str> {
        self.kind.as_deref()
    }
}

#[derive(Debug, Default)]
pub struct Routes(Vec<Route>);

/// Where a request finds a page.
#[derive(Default)]
pub struct Place {
    pub path: String,
    pub parameters: Json,
    /// The ones that the route itself says, and not the address.
    pub fixed: Vec<String>,
    /// What the page starts with, when nobody says anything else.
    pub defaults: Json,
    /// What the tab and the screen around already say.
    pub titles: Vec<String>,
}

impl Routes {
    pub fn add(&mut self, mut route: Route, above: Option<&str>) -> Result<(), BuildError> {
        let path = normalize_route(&route.path);
        route.path = above.map_or_else(|| path.to_string(), |above| format!("{above}/{path}"));
        route.parent = above.map(String::from).or(route.parent.as_deref().map(|p| normalize_route(p).to_string()));
        if self.0.iter().any(|r| r.path == route.path) {
            return Err(BuildError(format!("there are two routes /{}", route.path)));
        }
        let (path, children) = (route.path.clone(), std::mem::take(&mut route.children));
        self.0.push(route);
        children.into_iter().try_for_each(|child| self.add(child, Some(&path)))
    }

    pub fn all(&self) -> &[Route] {
        &self.0
    }
    pub fn patterns(&self) -> impl Iterator<Item = &str> {
        self.0.iter().map(|r| r.path.as_str())
    }
    pub fn opening(&self, page: &TypeMeta) -> impl Iterator<Item = &str> {
        self.0.iter().filter(|r| r.meta().is(page)).map(|r| r.path.as_str())
    }

    pub fn screens(&self) -> impl Iterator<Item = &'static TypeMeta> {
        self.0.iter().map(Route::meta)
    }

    pub fn missing_parent(&self) -> Option<&str> {
        self.0.iter().filter_map(|r| r.parent.as_deref()).find(|p| self.0.iter().all(|r| r.path != *p))
    }

    pub fn chain(&self, route: &str) -> Vec<Level<'_, Route>> {
        way::chain(&self.0, route)
    }
}

fn is_exactly(route: &str, path: &str) -> bool {
    path_of(route) == path.trim_matches('/')
}

fn own_title(page: &TypeMeta) -> Option<&str> {
    page.title.as_deref().filter(|t| !t.trim().is_empty())
}

fn tab_label(route: &Route) -> String {
    own_title(route.meta()).map_or_else(|| segment_label(route.last()), String::from)
}

impl Exchange<'_> {
    /// Refuses a route closed to the caller, or under one that is.
    pub fn ensure_open_route(&self, route: &str) -> Result<(), ActionError> {
        let who = self.request.identity.as_ref();
        for link in self.mateu.routes().chain(route) {
            access::ensure_may_open(who, link.of.meta())?;
            if !access::holds(who, link.of.eyes_only.as_ref()) {
                return Err(Forbidden(format!("route {} denied by its eyes_only", link.path)).into());
            }
        }
        if self.mateu.definitions().specs.routes.refuses(who, route) {
            return Err(Forbidden("route refused by routes.yaml".into()).into());
        }
        if let Some((page, _)) = self.mateu.registry().at(route) {
            access::ensure_may_open(who, page)?;
        }
        Ok(())
    }

    /// Where the routes have `page` on the way to what is asked for.
    pub fn place_of(&self, page: &TypeMeta) -> Option<Place> {
        self.place_in_yaml(page).or_else(|| self.place_in_code(page))
    }

    /// What the route fixes is as much the server's word as its parameters are.
    fn place_in_yaml(&self, page: &TypeMeta) -> Option<Place> {
        let routes = &self.mateu.definitions().specs.routes;
        // Another entry may be deeper on the way: the one that closes its records.
        let at = routes.opening(page.name).filter_map(|e| within(&e.route, path_of(&self.rq.route))).max_by_key(|at| at.len())?;
        let levels = routes.levels(at);
        let last = levels.last()?;
        let mut parameters = parameters_of(&levels);
        parameters.extend(last.of.fixed.clone());
        Some(Place { path: last.path.clone(), parameters, fixed: last.of.fixed.keys().cloned().collect(), defaults: last.of.defaults.clone(), titles: vec![] })
    }

    fn place_in_code(&self, page: &TypeMeta) -> Option<Place> {
        let mut chain = self.mateu.routes().chain(&self.rq.route);
        let at = chain.iter().rposition(|l| l.of.meta().is(page))?;
        chain.truncate(at + 1);
        let mut out = Place { path: chain[at].path.clone(), parameters: parameters_of(&chain), ..Place::default() };
        if at > 0 && !chain[at].of.own_level && is_exactly(&self.rq.route, &out.path) {
            out.titles.push(tab_label(chain[at].of));
            out.titles.extend(own_title(chain[at - 1].of.meta()).map(String::from));
        }
        Some(out)
    }

    /// The page a route written in code opens, when the request names none.
    pub fn routed(&self) -> Option<&'static TypeMeta> {
        let chain = self.mateu.routes().chain(&self.rq.route);
        let named = self.rq.server_side_type.as_deref();
        chain.last().filter(|_| named.is_none()).map(|l| l.of.meta())
    }

    /// The screen with tabs that is on the way to the page and the browser does not have yet.
    pub fn master(&self) -> Option<Increment> {
        let rq = self.rq;
        let chain = self.mateu.routes().chain(&rq.route);
        let from = chain.iter().rposition(|l| l.of.own_level).unwrap_or(0);
        let has = rq.consumed_route.as_deref().map(normalize_route).filter(|c| !c.is_empty()).map(|c| format!("/{c}"));
        let pending = chain[from.min(chain.len())..].iter().find(|l| has.as_deref().is_none_or(|has| l.path.len() > has.len() && l.path.starts_with(has)))?;
        if !rq.is_load() || !pending.of.is_app() {
            return None;
        }
        let who = self.request.identity.as_ref();
        let requested = format!("/{}", rq.path());
        let tabs: Vec<(&Route, String)> = (self.mateu.routes().0.iter())
            .filter(|r| r.parent.as_deref() == Some(&pending.of.path) && !r.own_level && self.mateu.shows(r.show.as_deref()))
            .filter(|r| access::holds(who, r.eyes_only.as_ref()) && access::holds(who, r.meta().eyes_only.as_ref()))
            .map(|r| (r, format!("{}{}", pending.path, &r.path[pending.of.path.len()..])))
            .collect();
        let drawing = self.drawing();
        let item = |(route, path): &(&Route, String)| {
            let selected = requested == *path || requested.starts_with(&format!("{path}/"));
            json!({"label": drawing.t(&tab_label(route)), "route": path, "visible": true, "selected": selected.then_some(true), "submenus": []})
        };
        let default = pending.of.default_child.as_deref().map(|d| format!("{}/{}", pending.path, normalize_route(d)));
        let home = if requested != pending.path {
            Some(requested.clone())
        } else {
            tabs.iter().find(|(_, path)| Some(path) == default.as_ref()).or(tabs.first()).map(|(_, path)| path.clone())
        };
        let menu = (!tabs.is_empty()).then(|| tabs.iter().map(item).collect());
        Some(self.shell_at(pending.of.meta(), home.as_deref(), &pending.path, menu, &parameters_of(&chain)))
    }
}
