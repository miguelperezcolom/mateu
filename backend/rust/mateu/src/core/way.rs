//! The way down to a page: the levels of a route and what they say. The routes written in code and the ones written in
//! YAML are both read here.

use super::build::said;
use super::increment::Increment;
use super::naming::humanize_constant;
use super::registry::{decoded, normalize_route};
use super::request::Exchange;
use super::routes::Route;
use crate::component::Json;
use crate::meta::TypeMeta;
use serde_json::{Value, json};

/// One of the routes of a table.
pub trait Stop {
    /// The whole route, with no slashes around: `hotels/:id`, `hotels/{id}`.
    fn pattern(&self) -> &str;
    /// The pattern of the one it is under.
    fn parent(&self) -> Option<&str>;
    /// `record` or `collection`, when it is said.
    fn kind(&self) -> Option<&str>;
}

/// A route of the table, where a request has it.
pub struct Level<'r, R> {
    pub of: &'r R,
    /// `/hotels/7`.
    pub path: String,
    pub parameters: Json,
}

/// A route with no slashes around it and no query.
pub fn path_of(route: &str) -> &str {
    normalize_route(route.split(['?', '#']).next().unwrap_or_default())
}

pub fn segments(path: &str) -> Vec<&str> {
    if path.is_empty() { vec![] } else { path.split('/').collect() }
}

pub fn parameter(segment: &str) -> Option<&str> {
    segment.strip_prefix(':').or_else(|| segment.strip_prefix('{')?.strip_suffix('}'))
}

fn last(pattern: &str) -> &str {
    pattern.rsplit('/').next().unwrap_or_default()
}

/// The values of `hotels/:id` in `hotels/42`; nothing when the route is another.
pub fn parameters(pattern: &str, path: &str) -> Option<Json> {
    let (pattern, path) = (segments(pattern), segments(path));
    if pattern.len() != path.len() {
        return None;
    }
    let mut out = Json::new();
    for (expected, given) in pattern.into_iter().zip(path) {
        match parameter(expected) {
            Some(name) if !given.is_empty() => drop(out.insert(name.into(), decoded(given).into())),
            None if expected == given => {}
            _ => return None,
        }
    }
    Some(out)
}

/// The route that answers a whole path: the one with more of it written as it is.
pub fn at<'r, R: Stop>(all: &'r [R], path: &str) -> Option<(&'r R, Json)> {
    let mut best: Option<(&R, Json)> = None;
    for stop in all {
        if let Some(found) = parameters(stop.pattern(), path)
            && best.as_ref().is_none_or(|(_, b)| found.len() < b.len())
        {
            best = Some((stop, found));
        }
    }
    best
}

/// From the outermost level to the deepest one that answers the route or the beginning of it.
pub fn chain<'r, R: Stop>(all: &'r [R], route: &str) -> Vec<Level<'r, R>> {
    let path = segments(path_of(route));
    let answers = |n: usize| at(all, &path[..n].join("/")).map(|(stop, _)| stop);
    let mut next = (path.len().min(1)..=path.len()).rev().find_map(answers);
    let mut out: Vec<Level<R>> = vec![];
    while let Some(stop) = next.filter(|_| out.len() <= all.len()) {
        let at = path[..segments(stop.pattern()).len().min(path.len())].join("/");
        let parameters = parameters(stop.pattern(), &at).unwrap_or_default();
        out.push(Level { of: stop, path: format!("/{at}"), parameters });
        next = stop.parent().and_then(|p| all.iter().find(|s| s.pattern() == p));
    }
    out.reverse();
    out
}

pub fn parameters_of<R>(levels: &[Level<R>]) -> Json {
    levels.iter().flat_map(|l| l.parameters.clone()).collect()
}

/// What a segment of a route is called when nobody says it.
pub fn segment_label(segment: &str) -> String {
    humanize_constant(&segment.replace(['-', '_'], " "))
}

/// What the browser is to know of the way to a page.
#[derive(Default)]
struct Way {
    parameters: Json,
    trail: Vec<Value>,
    /// It is under an app with a link back: that is the way out, and no trail is drawn.
    goes_back: bool,
}

impl Way {
    fn of<R: Stop>(route: &str, levels: &[Level<R>], title: impl Fn(&R) -> Option<String>, screen: impl Fn(&R) -> Option<&'static TypeMeta>) -> Self {
        let back_link = |l: &Level<R>| {
            let app = screen(l.of).and_then(|page| page.app.as_ref());
            app.and_then(|a| a.back_link.as_deref()).is_some_and(|b| b.eq_ignore_ascii_case("PARENT"))
        };
        let goes_back = levels.split_last().is_some_and(|(_, above)| above.iter().any(back_link));
        let whole = levels.last().is_some_and(|l| l.path.trim_matches('/') == path_of(route));
        let (mut known, mut trail) = (Json::new(), vec![]);
        for level in levels.iter().filter(|_| whole && !goes_back) {
            known.extend(level.parameters.clone());
            // The root is the application, not a level of it.
            if level.of.pattern().is_empty() {
                continue;
            }
            let last = last(level.of.pattern());
            let of_a_record = parameter(last).is_some();
            let kind = level.of.kind().unwrap_or(if of_a_record { "record" } else { "collection" });
            let title = title(level.of).filter(|t| !t.trim().is_empty());
            let label = title.and_then(|t| filled(&t, |name| known.get(name.strip_prefix("route.")?).map(text_of)));
            let mut step = json!({"route": level.path, "kind": kind});
            if let Some(label) = label.or_else(|| (kind == "collection" && !of_a_record).then(|| segment_label(last))) {
                step["label"] = label.into();
            }
            trail.push(step);
        }
        if trail.len() < 2 {
            trail.clear();
        }
        Self { parameters: parameters_of(levels), trail, goes_back }
    }
}

fn own_title(page: &TypeMeta) -> Option<&str> {
    said(page.title.as_deref()).or(page.app.as_ref().and_then(|a| a.title.as_deref()))
}

impl Exchange<'_> {
    fn way(&self) -> Way {
        let (route, registry) = (&self.rq.route, self.mateu.registry());
        let specs = &self.mateu.definitions().specs;
        let levels = specs.routes.levels(route);
        if !levels.is_empty() {
            let screen = |e: &crate::definitions::Entry| registry.by_name(e.view_model.as_deref()?);
            let title = |e: &crate::definitions::Entry| {
                let declared = said(e.title.as_deref()).map(String::from).or_else(|| specs.title_of(e.layout.as_deref()));
                declared.or_else(|| own_title(screen(e)?).map(String::from)).map(|t| self.mateu.interpolate(&t, self.request))
            };
            return Way::of(route, &levels, title, screen);
        }
        let levels = self.mateu.routes().chain(route);
        if !levels.is_empty() {
            let title = |r: &Route| said(r.said_title()).or(own_title(r.meta())).map(|t| self.mateu.interpolate(t, self.request));
            return Way::of(route, &levels, title, |r| Some(r.meta()));
        }
        let under = registry.resolve_by_prefix(route).and_then(|(_, prefix)| registry.at(&prefix));
        Way { parameters: under.map(|(_, parameters)| parameters).unwrap_or_default(), ..Way::default() }
    }

    /// The answer with what the browser is to know of the route: its parameters, and the levels down to it.
    pub fn located(&self, mut answer: Increment) -> Increment {
        let way = self.way();
        for fragment in answer.fragments.iter_mut().filter(|f| f["component"].is_object()) {
            if way.goes_back {
                without_breadcrumbs(&mut fragment["component"], 0);
            }
            if !(fragment["data"].is_null() || fragment["data"].is_object()) {
                continue;
            }
            if !way.parameters.is_empty() {
                fragment["data"]["_routeParams"] = way.parameters.clone().into();
            }
            if !way.trail.is_empty() {
                fragment["data"]["_trail"] = json!(way.trail);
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

/// A value as a text; nothing for none.
pub fn text_of(value: &Value) -> String {
    match value {
        Value::Null => String::new(),
        Value::String(text) => text.clone(),
        other => other.to_string(),
    }
}

/// A template with its `${…}` in their places; `None` when one of them has no value.
pub fn filled(template: &str, value: impl Fn(&str) -> Option<String>) -> Option<String> {
    let mut out = String::new();
    let mut rest = template;
    while let Some((before, after)) = rest.split_once("${") {
        let (name, after) = after.split_once('}')?;
        out += before;
        out += &value(name.trim()).filter(|v| !v.trim().is_empty())?;
        rest = after;
    }
    out += rest;
    Some(out.trim().to_string()).filter(|t| !t.is_empty())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn route_parameters() {
        assert_eq!(parameters("hotels/:id", "hotels/a%20b").unwrap()["id"], "a b");
        assert_eq!(parameters("hotels/{id}", "hotels/%zz").unwrap()["id"], "%zz");
        assert!(parameters("hotels/:id", "hotels").is_none());
        assert!(parameters("hotels/:id", "guests/1").is_none());
        assert_eq!(parameters("", ""), Some(Json::new()));
        assert_eq!(path_of("/_empty?a=1"), "");
    }
}
