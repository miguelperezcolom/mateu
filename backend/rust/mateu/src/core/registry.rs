//! The screens, by type name and by route.

use super::BuildError;
use super::header::triggered;
use super::naming::action_id;
use super::validation::unreadable_pattern;
use super::way::parameters;
use crate::Model;
use crate::component::Json;
use crate::meta::{ActionMeta, StepUp, TypeMeta};
use std::collections::{BTreeMap, HashSet};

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
    /// The types the screens are made of: known by name, and never opened by it.
    parts: BTreeMap<&'static str, Page>,
    /// Every type there is in the screens.
    types: Vec<Page>,
    known: HashSet<usize>,
}

/// Whether a request can name it: a list, or what has one inside.
fn is_named(page: Page) -> bool {
    page.is_list() || page.fields.iter().any(|f| f.embedded_list().is_some())
}

/// What a type can name in `step_up(actions = …)` besides its own methods.
fn built_in(page: &TypeMeta, made: &dyn Model) -> Vec<String> {
    let facets = made.facets();
    let mut out = vec![];
    let (create, save, delete) = (facets.creatable.is_some(), facets.editable.is_some() || facets.editable_view.is_some(), facets.deletable.is_some());
    let all = [("create", create), ("save", save), ("delete", delete)];
    out.extend(all.into_iter().filter(|(_, has)| *has || facets.crud.is_some()).map(|(name, _)| name.to_string()));
    out.extend(facets.wizard.map(|_| "finish".into()));
    out.extend(facets.draftable.map(|_| "saveDraft".into()));
    if page.is_list() {
        out.extend(crate::export::ExportFormat::ALL.map(|f| f.action_id().into()));
    }
    out.extend(crate::core::view::calls_of(made).into_iter().filter(|(kind, _, _)| *kind == "action").map(|(_, id, _)| id.to_string()));
    out
}

/// Something that would wait until the user confirms who they are, and that nobody runs.
fn unusable_step_up(page: &TypeMeta, made: &dyn Model) -> Option<String> {
    let wrong_age = |policy: &StepUp| policy.max_age_seconds.is_some_and(|s| s < 1).then(|| "step_up: max_age_seconds is at least 1".to_string());
    let runs = |a: &ActionMeta| a.is_offered() || triggered(page).iter().any(|t| t == a.id);
    if let Some(all) = &page.step_up {
        if all.actions.is_empty() {
            return Some("step_up of a type needs the actions that wait: actions = [\"save\"]".into());
        }
        // The actions of an inbox are data.
        let known = |name: &String| page.app.is_some() || page.action(name).is_some_and(runs) || built_in(page, made).contains(name);
        let unknown = all.actions.iter().find(|name| !known(&action_id(name)));
        if let Some(why) = unknown.map(|name| format!("step_up names '{name}', which is no action of it")).or_else(|| wrong_age(all)) {
            return Some(why);
        }
    }
    page.actions.iter().find_map(|a| {
        let policy = a.step_up.as_ref()?;
        let named = (!policy.actions.is_empty()).then(|| "step_up of a method is of that method: `actions` is of a type".to_string());
        let idle = (!runs(a)).then(|| "step_up is of a method that something of the screen runs".to_string());
        named.or(idle).or_else(|| wrong_age(policy)).map(|why| format!("{}: {why}", a.id))
    })
}

/// A call to another server where nothing would make it, or that goes nowhere.
fn unusable_call(page: &TypeMeta, facets: &crate::model::Facets) -> Option<String> {
    let nowhere = |name: &str, call: crate::rest::RestCall| (!call.goes_somewhere()).then(|| format!("{name} needs a source or a url"));
    if let Some(rows) = &page.rest_listing {
        let wrong = facets.listing.is_none().then(|| "rest_listing is of a List: a Crud reads its rows with its own code, and the rest have none".into());
        return wrong.or_else(|| nowhere("rest_listing", rows.call()));
    }
    if let Some(data) = &page.rest_data {
        let wrong = (page.is_list() || facets.wizard.is_some() || page.app.is_some()).then(|| "rest_data is of a form".into());
        return wrong.or_else(|| nowhere("rest_data", data.call()));
    }
    page.fields.iter().find_map(|f| nowhere(&format!("{}: rest_options", f.id), f.rest_options.as_ref()?.call())).or_else(|| {
        page.actions.iter().find_map(|a| {
            let call = a.rest_action.as_ref()?.call();
            let has_a_button = a.button.is_some() || a.toolbar.is_some() || a.action.is_some() || a.fab.is_some() || a.list_toolbar_button.is_some();
            let wrong = "rest_action goes with #[button], #[toolbar], #[action], #[fab] or #[list_toolbar_button]";
            if has_a_button { nowhere(&format!("{}: rest_action", a.id), call) } else { Some(format!("{}: {wrong}", a.id)) }
        })
    })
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

    /// A list a page embeds, or the page or record that embeds it.
    pub(crate) fn part(&self, name: &str) -> Option<Page> {
        self.parts.get(name).copied()
    }

    /// Notes what a screen is made of. A list a page embeds has a field for each thing the page says of it.
    pub(crate) fn learn(&mut self, page: Page) -> Result<(), BuildError> {
        if !self.known.insert(std::ptr::from_ref(page) as usize) {
            return Ok(());
        }
        self.types.push(page);
        if let Some(problem) = unreadable_pattern(page) {
            return Err(BuildError(problem));
        }
        // Two forms can have one name: no request says it. Two lists, or two types with a list, would answer for each other.
        if is_named(page)
            && let Some(there) = self.parts.insert(page.name, page)
        {
            return Err(BuildError(format!(
                "two types with a list are called {}: {} and {}. A request names them by it, rename one",
                page.name, there.path, page.path
            )));
        }
        if page.edit_in_drawer && !page.is_list() {
            return Err(BuildError(format!("{}: edit_in_drawer is of a list, and it is neither a Crud nor a List", page.name)));
        }
        let navigable = || {
            let page = (page.create)();
            page.facets().crud.is_some() || page.facets().navigable.is_some()
        };
        if page.split_crud && !navigable() {
            return Err(BuildError(format!("{}: split_crud is of a Crud or a Navigable list", page.name)));
        }
        if let Some(action) = page.actions.iter().find(|a| a.group_action.is_some() && !page.is_list()) {
            return Err(BuildError(format!("{}.{}: group_action is of a list", page.name, action.id)));
        }
        for (action, item) in page.actions.iter().filter_map(|a| Some((a, a.menu_item.as_ref()?))) {
            let of_a_remote = item.path.is_some() || item.consumed_route.is_some() || item.server_side_type.is_some() || item.explode || item.hidden;
            let problem = match item.remote.as_deref() {
                None if of_a_remote => "path, consumed_route, server_side_type, explode and hidden are of a menu_item with `remote`",
                Some(url) if url.trim().is_empty() => "remote needs the address of the other application",
                Some(_) if item.view.is_some() => "a menu_item goes to a view or is remote, not both",
                _ => continue,
            };
            return Err(BuildError(format!("{}.{}: {problem}", page.name, action.id)));
        }
        if let Some(kind) = &page.drag_rows {
            let of_a_list = "drag_rows is of a list, and it is neither a Crud nor a List";
            let unnamed = "drag_rows needs the type a DropZone accepts";
            let problem = [(!page.is_list(), of_a_list), (kind.trim().is_empty(), unnamed)].into_iter().find(|(is, _)| *is);
            if let Some((_, problem)) = problem {
                return Err(BuildError(format!("{}: {problem}", page.name)));
            }
        }
        let made = (page.create)();
        let facets = made.facets();
        unusable_call(page, &facets).map_or(Ok(()), |why| Err(BuildError(format!("{}: {why}", page.name))))?;
        unusable_step_up(page, &*made).map_or(Ok(()), |why| Err(BuildError(format!("{}: {why}", page.name))))?;
        if facets.app.is_some_and(|a| a.has_global_search()) && facets.global_search.is_none() {
            return Err(BuildError(format!("{} has a global search and nothing to answer it: implement GlobalSearch", page.name)));
        }
        if page.app.is_none() && (facets.notifications.is_some() || facets.global_search.is_some()) {
            return Err(BuildError(format!("{}: Notifications and GlobalSearch are of the struct with `app`: nobody asks another one", page.name)));
        }
        for field in &page.fields {
            if field.link_to.is_some() && (field.nested().is_some() || field.row().is_some() || field.has_no_value()) {
                return Err(BuildError(format!("{}.{}: link_to is of a field with a value of its own", page.name, field.id)));
            }
            if field.edit_in_drawer && (field.embedded_list().is_none() || field.subresource.is_none()) {
                return Err(BuildError(format!(
                    "{}.{}: edit_in_drawer is of a list, or of a field that has one with #[field(subresource)]",
                    page.name, field.id
                )));
            }
            if let Some(list) = field.embedded_list() {
                let context = field.subresource.iter().flat_map(|s| &s.context);
                if let Some(wrong) = context.into_iter().find(|c| c.split_once('=').is_none_or(|(to, _)| list.field(to.trim()).is_none())) {
                    let text = format!("{}.{}: the context \"{wrong}\" is not `a field of {} = a field of the page`", page.name, field.id, list.name);
                    return Err(BuildError(text));
                }
                self.learn(list)?;
            }
            if field.nested().or(field.row()).is_some_and(|inside| inside.rest_data.is_some()) {
                return Err(BuildError(format!("{}.{}: rest_data is of a page, and this is a part of one", page.name, field.id)));
            }
            field.nested().or(field.row()).map_or(Ok(()), |inside| self.learn(inside))?;
        }
        if let Some(view) = (page.create)().facets().editable_view {
            self.learn(view.record())?;
        }
        if page.is_list() {
            page.records().into_iter().try_for_each(|record| self.learn(record))?;
        }
        Ok(())
    }

    /// A list and a screen are looked for by the same name.
    pub(crate) fn told_apart(&self) -> Result<(), BuildError> {
        let clash = self.parts.values().find_map(|part| Some((part, self.by_name(part.name).filter(|page| !page.is(part) && part.is_list())?)));
        match clash {
            Some((part, page)) => Err(BuildError(format!("a list and a screen are called {}: {} and {}, rename one", part.name, part.path, page.path))),
            None => Ok(()),
        }
    }

    /// Whether some screen, or part of one, has a method with this id.
    pub(crate) fn has_method(&self, id: &str) -> bool {
        self.types.iter().chain(self.by_name.values()).any(|t| t.action(id).is_some())
    }

    /// Every type of the screens, in the order they were found.
    pub fn types(&self) -> &[Page] {
        &self.types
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
