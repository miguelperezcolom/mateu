//! Whether an address that is closed keeps the caller from what a request names some other way: a page by its type, a
//! record by its id.

use super::access;
use super::registry::normalize_route;
use super::request::Exchange;
use super::way::{self, parameter, parameters, path_of, segments};
use crate::effect::{ActionError, Forbidden};
use crate::meta::{FieldMeta, TypeMeta};

/// Two routes that some address is of both.
fn alike(one: &str, other: &str) -> bool {
    let (one, other) = (segments(one), segments(other));
    one.len() == other.len() && one.iter().zip(&other).all(|(a, b)| a == b || parameter(a).is_some() || parameter(b).is_some())
}

/// `path` as far as `pattern` goes, when it is one of its addresses.
pub fn within<'p>(pattern: &str, path: &'p str) -> Option<&'p str> {
    let end = match segments(pattern).len() {
        0 => 0,
        n => path.match_indices('/').nth(n - 1).map_or(path.len(), |(at, _)| at),
    };
    parameters(pattern, &path[..end]).map(|_| &path[..end])
}

fn joined(head: &str, tail: &str) -> String {
    if head.is_empty() { tail.into() } else { format!("{head}/{tail}") }
}

/// A segment as it is written in an address.
fn written(id: &str) -> String {
    crate::definitions::encoded(id)
}

/// Whether a page, or what it holds, has the list; `named`: in the field of that name.
fn shows(page: &TypeMeta, list: &TypeMeta, named: Option<&str>, depth: usize) -> bool {
    const DEEPEST: usize = 4;
    if depth == DEEPEST {
        return false;
    }
    let is_it = |id: &str| named.is_none_or(|n| n.replace('-', "").eq_ignore_ascii_case(id));
    let held = |f: &FieldMeta| f.embedded_list().or(f.nested()).or(f.row());
    if page.is_list() {
        return named.is_some() && page.records().iter().any(|r| shows(r, list, named, depth + 1));
    }
    page.fields.iter().any(|f| held(f).is_some_and(|t| t.is(list) && is_it(f.id) || shows(t, list, named, depth + 1)))
}

impl Exchange<'_> {
    /// The addresses the application gives a page; where an app or another page shows it is not one of them.
    fn addresses<'x>(&'x self, page: &'x TypeMeta) -> Vec<&'x str> {
        self.binding(page).chain(page.route.as_deref().map(normalize_route)).collect()
    }

    /// The routes that name a page, in YAML or in code.
    fn binding<'x>(&'x self, page: &'x TypeMeta) -> impl Iterator<Item = &'x str> {
        let of_yaml = self.mateu.definitions().specs.routes.opening(page.name).map(|e| e.route.as_str());
        of_yaml.chain(self.mateu.routes().opening(page))
    }

    fn opens(&self, route: &str) -> bool {
        self.ensure_open_route(route).is_ok()
    }

    /// The routes that are closed to the caller.
    fn closed(&self) -> Vec<&str> {
        let of_yaml = self.mateu.definitions().specs.routes.entries.iter().map(|e| e.route.as_str());
        of_yaml.chain(self.mateu.routes().patterns()).filter(|r| !self.opens(r)).collect()
    }

    pub fn closes_something(&self) -> bool {
        !self.closed().is_empty()
    }

    /// Refuses a page that is asked for at a closed address, or by its name when all of its addresses are closed.
    pub fn ensure_open_page(&self, page: &TypeMeta) -> Result<(), ActionError> {
        access::ensure_may_open(self.request.identity.as_ref(), page)?;
        // Its own route opens it when no other route does: with others, they say who opens it.
        let declared = page.route.as_deref().map(normalize_route).filter(|at| self.opens(at));
        let bound = |at: &str| self.binding(page).any(|b| b == at);
        let own: Vec<&str> = self.addresses(page).into_iter().filter(|at| declared != Some(at) || bound(at)).collect();
        let path = path_of(&self.rq.route);
        let here = own.iter().filter_map(|at| within(at, path)).max_by_key(|at| at.len());
        let open = match here {
            Some(at) => self.opens(at),
            None => own.is_empty() || own.iter().any(|at| self.opens(at)),
        };
        if open { Ok(()) } else { Err(Forbidden(format!("the addresses of {} are not for the caller", page.name)).into()) }
    }

    /// The pages a request can be for: the one it names, and the ones of its route.
    pub fn ensure_open_pages(&self) -> Result<(), ActionError> {
        let (rq, registry) = (self.rq, self.mateu.registry());
        let named = rq.server_side_type.as_deref().and_then(|t| registry.by_name(t));
        let of_the_route = [registry.resolve(None, &rq.route), registry.resolve_by_prefix(&rq.route).map(|(page, _)| page)];
        // An app at the root answers any route: its own rules are asked when it is drawn.
        let of_the_route = of_the_route.into_iter().flatten().filter(|p| p.app.is_none());
        // A list knows where it is: a page can have it, with its seal.
        named.into_iter().chain(of_the_route).filter(|p| !p.is_list()).try_for_each(|page| self.ensure_open_page(page))
    }

    /// Whether the caller may open a record. One of the addresses the application gives its list has to open it. When
    /// the list has none, no closed address may hang from a page that shows it. `base`: where the list is, for the
    /// values of its parameters.
    pub fn opens_record(&self, list: &TypeMeta, base: &str, id: &str, edits: bool) -> bool {
        let closed = self.closed();
        if closed.is_empty() {
            return true;
        }
        let mut names = vec![id.to_string(), written(id)];
        if edits {
            names.extend([format!("{id}/edit"), format!("{}/edit", written(id))]);
        }
        self.opens_all(list, base, &names, &closed)
    }

    pub fn opens_new(&self, list: &TypeMeta, base: &str) -> bool {
        // An address for any record says nothing of a new one.
        let closed: Vec<_> = self.closed().into_iter().filter(|r| r.rsplit('/').next() == Some("new")).collect();
        closed.is_empty() || self.opens_all(list, base, &["new".into()], &closed)
    }

    fn opens_all(&self, list: &TypeMeta, base: &str, names: &[String], closed: &[&str]) -> bool {
        let own = self.addresses(list);
        if own.is_empty() {
            return !closed.iter().any(|c| names.iter().any(|name| self.is_of(c, list, name)));
        }
        let creates = names == ["new"];
        own.iter().any(|pattern| {
            let here = within(pattern, path_of(base));
            names.iter().all(|name| {
                let route = joined(here.unwrap_or(pattern), name);
                let kept = closed.iter().any(|c| alike(c, &route));
                if creates { !kept } else { self.opens(&route) && !(here.is_none() && kept) }
            })
        })
    }

    /// Whether a closed route is the one of a record of a list with no address: it hangs from the page that shows the
    /// list (`guests/:guest/rooms/:id`), and opens no page of its own.
    fn is_of(&self, closed: &str, list: &TypeMeta, name: &str) -> bool {
        let (path, length) = (segments(closed), segments(name).len());
        let routes = &self.mateu.definitions().specs.routes;
        let opens_a_page = routes.entries.iter().any(|e| e.route == closed && (e.view_model.is_some() || e.layout.is_some()));
        if path.len() < length || opens_a_page || self.mateu.registry().at(closed).is_some() || self.mateu.routes().patterns().any(|p| p == closed) {
            return false;
        }
        let (above, last) = path.split_at(path.len() - length);
        alike(&last.join("/"), name)
            && (0..=above.len()).rev().any(|n| {
                let prefix = above[..n].join("/");
                let bound = || self.mateu.registry().by_name(routes.at(&prefix)?.entry.view_model.as_deref()?);
                let in_code = || way::at(self.mateu.routes().all(), &prefix).map(|(r, _)| r.meta());
                let page = self.mateu.registry().at(&prefix).map(|(p, _)| p).or_else(bound).or_else(in_code);
                page.is_some_and(|p| shows(p, list, above.last().copied().filter(|_| n < above.len()), 0))
            })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_part_of_a_path_that_is_of_a_pattern() {
        assert_eq!(within("guests/:id", "guests/3/rooms/7"), Some("guests/3"));
        assert_eq!(within("guests", "guests"), Some("guests"));
        assert_eq!(within("guests", "guest/3"), None);
        assert_eq!(within("a/b", "a"), None);
        assert_eq!(within("", "a"), Some(""));
        assert!(alike("a/:id", "a/{other}") && !alike("a/:id", "b/7") && !alike("a", "a/b"));
    }
}
