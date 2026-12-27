//! The screens, by type name and by route.

use super::BuildError;
use crate::component::Json;
use crate::meta::TypeMeta;
use std::collections::BTreeMap;

/// A route with no slashes around it; the names that stand for "none" are none.
pub fn normalize_route(route: &str) -> &str {
    match route.trim_matches('/') {
        "_empty" | "_no_route" | "_no_home_route" => "",
        route => route,
    }
}

type Page = &'static TypeMeta;

#[derive(Debug, Default)]
pub struct Registry {
    by_name: BTreeMap<&'static str, Page>,
    by_route: BTreeMap<String, Page>,
    mounts: Vec<String>,
    app: Option<Page>,
}

impl Registry {
    pub(crate) fn register(&mut self, page: Page) -> Result<(), BuildError> {
        if self.by_name.get(page.name).is_some_and(|there| !there.is(page)) {
            return Err(BuildError(format!("two screens are called {}: the wire names a screen by its type, rename one", page.name)));
        }
        self.by_name.insert(page.name, page);
        let Some(route) = &page.route else { return Ok(()) };
        let route = normalize_route(route).to_string();
        if let Some(there) = self.by_route.insert(route.clone(), page)
            && !there.is(page)
        {
            return Err(BuildError(format!("{} and {} have the same route: /{route}", there.name, page.name)));
        }
        if page.app.is_some() {
            if self.app.is_none() || route.is_empty() {
                self.app = Some(page);
            }
            if !route.is_empty() {
                self.mounts.push(route);
            }
        }
        Ok(())
    }

    pub fn pages(&self) -> impl Iterator<Item = Page> {
        self.by_name.values().copied()
    }

    pub fn by_name(&self, name: &str) -> Option<Page> {
        self.by_name.get(name).copied()
    }

    /// The app at the root, or the first one.
    pub fn app(&self) -> Option<Page> {
        self.app
    }

    /// The page at exactly this route, with the values of its `:parameters`.
    pub fn at(&self, route: &str) -> Option<(Page, Json)> {
        let path = normalize_route(route.split('?').next().unwrap_or_default());
        if let Some(page) = self.by_route.get(path) {
            return Some((page, Json::new()));
        }
        self.by_route.iter().find_map(|(pattern, page)| Some((*page, parameters(pattern, path)?)))
    }

    /// By its type's name; else by its route, also below an app's mount; else the app, at the root.
    pub fn resolve(&self, name: Option<&str>, route: &str) -> Option<Page> {
        if let Some(page) = name.and_then(|n| self.by_name(n)) {
            return Some(page);
        }
        let path = normalize_route(route.split('?').next().unwrap_or_default());
        self.at(path).or_else(|| self.at(self.under_mount(path)?)).map(|(page, _)| page).or(if path.is_empty() { self.app } else { None })
    }

    fn under_mount<'a>(&self, path: &'a str) -> Option<&'a str> {
        self.mounts.iter().find_map(|mount| path.strip_prefix(mount.as_str())?.strip_prefix('/'))
    }

    /// The page at this route or at the longest part of it that is one, and that part.
    pub fn resolve_by_prefix(&self, route: &str) -> Option<(Page, String)> {
        let path = normalize_route(route.split('?').next().unwrap_or_default());
        if self.at(path).is_none()
            && let Some(found) = self.under_mount(path).and_then(|rest| self.resolve_by_prefix(rest))
        {
            return Some(found);
        }
        let mut prefix = path;
        while !prefix.is_empty() {
            if let Some((page, _)) = self.at(prefix) {
                return Some((page, prefix.to_string()));
            }
            prefix = prefix.rsplit_once('/').map_or("", |(head, _)| head);
        }
        None
    }
}

/// The values of `hotels/:id` in `hotels/42`.
fn parameters(pattern: &str, path: &str) -> Option<Json> {
    if !pattern.contains(':') || pattern.split('/').count() != path.split('/').count() {
        return None;
    }
    let mut out = Json::new();
    for (expected, given) in pattern.split('/').zip(path.split('/')) {
        match expected.strip_prefix(':') {
            Some(name) if !given.is_empty() => {
                out.insert(name.into(), decoded(given).into());
            }
            _ if expected == given => {}
            _ => return None,
        }
    }
    Some(out)
}

/// Percent-decoding of one segment; what is not UTF-8 stays as it came.
pub(crate) fn decoded(segment: &str) -> String {
    let mut out = Vec::new();
    let bytes = segment.as_bytes();
    let mut i = 0;
    while i < bytes.len() {
        let hex = |at: usize| bytes.get(at).and_then(|b| (*b as char).to_digit(16));
        match (bytes[i], hex(i + 1), hex(i + 2)) {
            (b'%', Some(high), Some(low)) => {
                out.push((high * 16 + low) as u8);
                i += 3;
            }
            (byte, _, _) => {
                out.push(byte);
                i += 1;
            }
        }
    }
    String::from_utf8(out).unwrap_or_else(|_| segment.into())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn route_parameters() {
        assert_eq!(parameters("hotels/:id", "hotels/a%20b").unwrap()["id"], "a b");
        assert_eq!(parameters("hotels/:id", "hotels/%zz").unwrap()["id"], "%zz");
        assert!(parameters("hotels/:id", "hotels").is_none());
        assert!(parameters("hotels/:id", "guests/1").is_none());
        assert_eq!(normalize_route("/_empty"), "");
    }
}
