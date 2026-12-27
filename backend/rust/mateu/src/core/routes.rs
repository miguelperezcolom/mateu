//! Routes written in code: which screen each opens, for whom, and which are the tabs of the screen above.

use super::BuildError;
use super::access;
use super::increment::Increment;
use super::naming::humanize_constant;
use super::registry::{normalize_route, parameters};
use super::request::Exchange;
use crate::component::Json;
use crate::effect::{ActionError, Forbidden};
use crate::meta::{Describe, Gate, TypeMeta};
use crate::{Mateu, Model};
use serde_json::{Value, json};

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

    fn meta(&self) -> &'static TypeMeta {
        (self.view)()
    }
    fn last(&self) -> &str {
        self.path.rsplit('/').next().unwrap_or_default()
    }
    fn is_app(&self) -> bool {
        self.meta().app.is_some()
    }
    fn is_record(&self) -> bool {
        self.kind.as_deref().map_or_else(|| self.last().starts_with(':'), |k| k == "record")
    }
}

#[derive(Debug, Default)]
pub struct Routes(Vec<Route>);

/// One route of the way down to a page, as the request has it.
pub struct Link<'r> {
    pub route: &'r Route,
    pub path: String,
}

/// Where a request finds a page.
#[derive(Default)]
pub struct Place {
    pub path: String,
    pub parameters: Json,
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

    pub fn screens(&self) -> impl Iterator<Item = &'static TypeMeta> {
        self.0.iter().map(Route::meta)
    }

    pub fn missing_parent(&self) -> Option<&str> {
        self.0.iter().filter_map(|r| r.parent.as_deref()).find(|p| self.0.iter().all(|r| r.path != *p))
    }

    fn at(&self, path: &str) -> Option<&Route> {
        self.0.iter().find(|r| r.path == path).or_else(|| self.0.iter().find(|r| parameters(&r.path, path).is_some()))
    }

    /// From the screen at the top to the deepest one the route names.
    pub fn chain(&self, route: &str) -> Vec<Link<'_>> {
        let path = normalize_route(route.split(['?', '#']).next().unwrap_or_default());
        let segments: Vec<&str> = path.split('/').collect();
        let Some(mut found) = (1..=segments.len()).rev().find_map(|n| self.at(&segments[..n].join("/"))) else { return vec![] };
        let mut out = vec![];
        while out.len() <= self.0.len() {
            let depth = found.path.split('/').count();
            out.push(Link { route: found, path: format!("/{}", segments[..depth.min(segments.len())].join("/")) });
            let Some(above) = found.parent.as_deref().and_then(|p| self.0.iter().find(|r| r.path == p)) else { break };
            found = above;
        }
        out.reverse();
        out
    }
}

fn is_exactly(route: &str, path: &str) -> bool {
    normalize_route(route.split(['?', '#']).next().unwrap_or_default()) == path.trim_matches('/')
}

fn parameters_of(chain: &[Link]) -> Json {
    chain.iter().filter_map(|l| parameters(&l.route.path, l.path.trim_matches('/'))).flatten().collect()
}

fn own_title(page: &TypeMeta) -> Option<&str> {
    page.title.as_deref().filter(|t| !t.trim().is_empty())
}

fn segment_label(segment: &str) -> String {
    humanize_constant(&segment.replace(['-', '_'], " "))
}

fn tab_label(route: &Route) -> String {
    own_title(route.meta()).map_or_else(|| segment_label(route.last()), String::from)
}

impl Mateu {
    /// The values of the parameters of a route, whoever wrote it.
    pub(crate) fn parameters(&self, route: &str) -> Json {
        let chain = self.routes().chain(route);
        if !chain.is_empty() {
            return parameters_of(&chain);
        }
        let registry = self.registry();
        registry.resolve_by_prefix(route).and_then(|(_, prefix)| registry.at(&prefix)).map(|(_, parameters)| parameters).unwrap_or_default()
    }
}

impl Exchange<'_> {
    /// Refuses a route closed to the caller, or under one that is.
    pub fn ensure_open_route(&self, route: &str) -> Result<(), ActionError> {
        let who = self.request.identity.as_ref();
        for link in self.mateu.routes().chain(route) {
            access::ensure_may_open(who, link.route.meta())?;
            if !access::holds(who, link.route.eyes_only.as_ref()) {
                return Err(Forbidden(format!("route {} denied by its eyes_only", link.path)).into());
            }
        }
        if let Some((page, _)) = self.mateu.registry().at(route) {
            access::ensure_may_open(who, page)?;
        }
        Ok(())
    }

    /// Where the routes written in code have `page` on the way to what is asked for.
    pub fn place_of(&self, page: &TypeMeta) -> Option<Place> {
        let mut chain = self.mateu.routes().chain(&self.rq.route);
        let at = chain.iter().rposition(|l| l.route.meta().is(page))?;
        chain.truncate(at + 1);
        let mut out = Place { path: chain[at].path.clone(), parameters: parameters_of(&chain), titles: vec![] };
        if at > 0 && !chain[at].route.own_level && is_exactly(&self.rq.route, &out.path) {
            out.titles.push(tab_label(chain[at].route));
            out.titles.extend(own_title(chain[at - 1].route.meta()).map(String::from));
        }
        Some(out)
    }

    /// The page a route written in code opens, when the request names none.
    pub fn routed(&self) -> Option<&'static TypeMeta> {
        let chain = self.mateu.routes().chain(&self.rq.route);
        let named = self.rq.server_side_type.as_deref();
        chain.last().filter(|_| named.is_none()).map(|l| l.route.meta())
    }

    /// The screen with tabs that is on the way to the page and the browser does not have yet.
    pub fn master(&self) -> Option<Increment> {
        let rq = self.rq;
        let chain = self.mateu.routes().chain(&rq.route);
        let from = chain.iter().rposition(|l| l.route.own_level).unwrap_or(0);
        let has = rq.consumed_route.as_deref().map(normalize_route).filter(|c| !c.is_empty()).map(|c| format!("/{c}"));
        let pending = chain[from.min(chain.len())..].iter().find(|l| has.as_deref().is_none_or(|has| l.path.len() > has.len() && l.path.starts_with(has)))?;
        if !rq.is_load() || !pending.route.is_app() {
            return None;
        }
        let who = self.request.identity.as_ref();
        let requested = format!("/{}", rq.path());
        let tabs: Vec<(&Route, String)> = (self.mateu.routes().0.iter())
            .filter(|r| r.parent.as_deref() == Some(&pending.route.path) && !r.own_level && self.mateu.shows(r.show.as_deref()))
            .filter(|r| access::holds(who, r.eyes_only.as_ref()) && access::holds(who, r.meta().eyes_only.as_ref()))
            .map(|r| (r, format!("{}{}", pending.path, &r.path[pending.route.path.len()..])))
            .collect();
        let drawing = self.drawing();
        let item = |(route, path): &(&Route, String)| {
            let selected = requested == *path || requested.starts_with(&format!("{path}/"));
            json!({"label": drawing.t(&tab_label(route)), "route": path, "visible": true, "selected": selected.then_some(true), "submenus": []})
        };
        let default = pending.route.default_child.as_deref().map(|d| format!("{}/{}", pending.path, normalize_route(d)));
        let home = if requested != pending.path {
            Some(requested.clone())
        } else {
            tabs.iter().find(|(_, path)| Some(path) == default.as_ref()).or(tabs.first()).map(|(_, path)| path.clone())
        };
        let menu = (!tabs.is_empty()).then(|| tabs.iter().map(item).collect());
        Some(self.shell_at(pending.route.meta(), home.as_deref(), &pending.path, menu, &parameters_of(&chain)))
    }

    /// The answer with what the browser is to know of the route: its parameters, and the levels down to it.
    pub fn located(&self, mut answer: Increment) -> Increment {
        let route = &self.rq.route;
        let chain = self.mateu.routes().chain(route);
        let parameters = self.mateu.parameters(route);
        let back_link = |l: &Link| l.route.meta().app.as_ref().and_then(|a| a.back_link.as_deref()).is_some_and(|b| b.eq_ignore_ascii_case("PARENT"));
        let goes_back = chain.split_last().is_some_and(|(_, above)| above.iter().any(back_link));
        let whole = chain.len() > 1 && chain.last().is_some_and(|l| is_exactly(route, &l.path));
        let level = |l: &Link| {
            let page = l.route.meta();
            let title = l.route.title.as_deref().or(own_title(page)).or(page.app.as_ref().and_then(|a| a.title.as_deref()));
            let record = l.route.is_record();
            let label = title.map(String::from).or_else(|| (!record).then(|| segment_label(l.route.last())));
            super::build::obj(json!({"route": l.path, "label": label, "kind": if record { "record" } else { "collection" }}))
        };
        let trail: Vec<Json> = if whole && !goes_back { chain.iter().map(level).collect() } else { vec![] };
        for fragment in answer.fragments.iter_mut().filter(|f| f["component"].is_object()) {
            if goes_back {
                without_breadcrumbs(&mut fragment["component"], 0);
            }
            if parameters.is_empty() && trail.is_empty() {
                continue;
            }
            if fragment["data"].is_null() {
                fragment["data"] = json!({});
            }
            if !parameters.is_empty() {
                fragment["data"]["_routeParams"] = parameters.clone().into();
            }
            if !trail.is_empty() {
                fragment["data"]["_trail"] = json!(trail);
            }
        }
        answer
    }
}

fn without_breadcrumbs(node: &mut Value, depth: usize) {
    const DEEPEST: usize = 200;
    if depth > DEEPEST {
        return;
    }
    match node {
        Value::Array(nodes) => nodes.iter_mut().for_each(|n| without_breadcrumbs(n, depth + 1)),
        Value::Object(members) => {
            if let Some(page) = members.get_mut("metadata").filter(|m| m["type"] == "Page") {
                page["noBreadcrumbs"] = true.into();
            }
            members.iter_mut().filter(|(k, _)| *k != "initialData").for_each(|(_, n)| without_breadcrumbs(n, depth + 1));
        }
        _ => {}
    }
}
