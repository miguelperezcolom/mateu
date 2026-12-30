//! Where the drawing of a page is: whose request it answers and how deep it has gone. Its methods, which turn a
//! screen into components, are in `fields`, `forms`, `header`, `parts` and `view`.

use super::access::{self, Kept, NOTHING, Who};
use super::naming::humanize;
use super::registry::normalize_route;
use crate::component::Json;
use crate::context::RequestContext;
use crate::meta::{FieldMeta, Kind, TypeMeta};
use crate::{Mateu, Model};
use std::ops::Deref;

/// What a record page is for; a form of its own is none of them.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum RecordMode {
    View,
    Edit,
    New,
}

#[derive(Clone)]
pub struct Drawing<'a> {
    pub mateu: &'a Mateu,
    pub request: &'a RequestContext,
    pub kept: &'a Kept,
    /// The route the browser is at.
    pub route: String,
    /// The route the page says it was drawn for.
    pub host_route: String,
    /// Before the ids of the fields of a nested form: `supplier-`.
    pub prefix: String,
    /// The types being drawn, outermost first: one inside itself is not drawn again.
    pub owners: Vec<&'static TypeMeta>,
    /// The keys of the tabs around what is being drawn.
    pub tab_keys: Vec<String>,
    /// The nested form whose action is being answered.
    pub nested_path: String,
    pub mode: Option<RecordMode>,
    /// The step of a wizard being drawn: the fields of the others are not in the page.
    pub step: Option<i64>,
    /// A tab's content asked for on its own.
    pub island: bool,
    /// Whose the record being drawn is and its id: its seal is no good for another.
    pub record: Option<String>,
    /// The parameters of the routes the page is under: what the lists it embeds are about.
    pub scope: Json,
    /// The ones that anybody who writes an address cannot say.
    pub fixed: Vec<String>,
    /// What the route starts the page with, when nobody says anything else.
    pub defaults: Json,
    /// The page around what the application's code shows.
    pub on_screen: Option<std::sync::Arc<crate::listing::OnScreen>>,
    /// What is already written around the page: it does not say it again.
    pub titles: Vec<String>,
    /// How many rows the lists of the page have, by field, when it says it.
    pub counts: Json,
    /// The record has what the browser posted, not only what the store says.
    pub touched: bool,
}

/// A nested form's value, or a new one where there is none.
pub enum Held<'m> {
    There(&'m dyn Model),
    New(Box<dyn Model>),
}

impl Deref for Held<'_> {
    type Target = dyn Model;
    fn deref(&self) -> &Self::Target {
        match self {
            Self::There(model) => *model,
            Self::New(model) => &**model,
        }
    }
}

const MAX_SINGLE_COLUMN_FIELDS: usize = 6;

impl<'a> Drawing<'a> {
    pub fn new(mateu: &'a Mateu, request: &'a RequestContext, route: &str) -> Self {
        Self {
            mateu,
            request,
            kept: &NOTHING,
            route: route.into(),
            host_route: "_empty".into(),
            prefix: String::new(),
            owners: vec![],
            tab_keys: vec![],
            nested_path: String::new(),
            mode: None,
            step: None,
            island: false,
            record: None,
            scope: Json::new(),
            fixed: vec![],
            defaults: Json::new(),
            on_screen: None,
            titles: vec![],
            counts: Json::new(),
            touched: false,
        }
    }

    pub fn who(&self) -> Who<'a> {
        Who { identity: self.request.identity.as_ref(), kept: self.kept }
    }

    /// `text` in the user's language.
    pub fn t(&self, text: &str) -> String {
        self.mateu.translate(text, self.request)
    }
    pub fn opt_t(&self, text: Option<&str>) -> Option<String> {
        text.map(|t| self.t(t))
    }

    pub fn inside(&self, prefix: String, owner: &'static TypeMeta) -> Self {
        let mut out = self.clone();
        out.prefix = prefix;
        out.owners.push(owner);
        out
    }

    pub fn within_tab(&self, key: Option<&str>) -> Self {
        let mut out = self.clone();
        out.tab_keys.extend(key.filter(|k| !k.trim().is_empty()).map(String::from));
        out
    }

    /// Of the form: what has a place of its own in the page, or is not for the caller, is not.
    pub fn visible(&self, field: &FieldMeta) -> bool {
        let elsewhere = field.timestamp.is_some()
            || field.kpi.is_some()
            || field.header_badge.is_some()
            || field.page_avatar
            || field.page_header
            || field.page_footer
            || field.widget
            || field.state_only;
        let by_mode = match self.mode {
            Some(RecordMode::View) => field.hidden_in_view,
            Some(RecordMode::Edit) => field.hidden_in_editor,
            Some(RecordMode::New) => field.hidden_in_create || is_technical_id(field),
            None => false,
        };
        let another_step = self.step.is_some_and(|s| s != field.step.unwrap_or(1));
        !elsewhere && !by_mode && !another_step && access::may_read(self.who(), field)
    }

    pub fn nested_value<'m>(&self, page: &'m dyn Model, field: &FieldMeta) -> Option<Held<'m>> {
        let nested = field.nested()?;
        Some(match page.field(field.id).and_then(|f| f.model()) {
            Some(model) => Held::There(model),
            None => Held::New((nested.create)()),
        })
    }

    pub fn form_columns(&self, page: &TypeMeta) -> i64 {
        match page.form_layout.as_ref().and_then(|l| l.columns) {
            Some(columns) if columns >= 1 => columns,
            _ if !page.zones.is_empty() => 2,
            _ if count_visible(page, &mut vec![]) <= MAX_SINGLE_COLUMN_FIELDS => 1,
            _ => 2,
        }
    }

    pub fn labels_aside(&self, page: &TypeMeta, fields: &[&FieldMeta], columns: i64) -> bool {
        let layout = page.form_layout.as_ref();
        match layout.and_then(|l| l.labels_aside.as_deref()) {
            Some("ASIDE") => return true,
            Some("TOP") => return false,
            _ => {}
        }
        let declared = layout.and_then(|l| l.columns).unwrap_or(0);
        if (declared < 1 && page.zones.is_empty()) || columns != 1 || fields.len() < 6 {
            return false;
        }
        fields.iter().all(|f| {
            let short = f.label.clone().unwrap_or_else(|| humanize(f.id)).chars().count() <= 20;
            let tall = f.multiline || matches!(f.stereotype.as_deref(), Some("textarea" | "richText"));
            let plain = !matches!(f.kind, Kind::List(_) | Kind::Model(_) | Kind::Map | Kind::Component | Kind::Json | Kind::Time);
            short && !tall && plain
        })
    }

    /// The tab the route names, among tabs with these keys.
    pub fn routed_tab(&self, keys: &[Option<&str>]) -> Option<String> {
        let path = normalize_route(self.route.split('?').next().unwrap_or_default());
        let segments: Vec<&str> = path.split('/').filter(|s| !s.is_empty()).collect();
        let outer = &self.tab_keys;
        // The deepest segment that is one of these keys and comes right after the keys of the tabs around.
        (outer.len()..segments.len()).rev().map(|i| (segments[i], &segments[i - outer.len()..i])).find_map(|(segment, before)| {
            let known = keys.iter().flatten().any(|k| *k == segment);
            (known && before.iter().zip(outer).all(|(s, k)| s == k)).then(|| segment.to_string())
        })
    }
}

/// The fields that take a place in some form of the type: what decides its columns must not depend on the caller.
fn count_visible(page: &TypeMeta, visiting: &mut Vec<&'static str>) -> usize {
    let mut count = 0;
    for f in &page.fields {
        let elsewhere = f.kpi.is_some() || f.header_badge.is_some() || f.timestamp.is_some() || f.version || f.page_avatar || f.page_header || f.page_footer;
        if f.always_hidden() || matches!(f.kind, Kind::Component) || elsewhere {
            continue;
        }
        match f.nested() {
            Some(nested) if f.inline && !visiting.contains(&nested.name) => {
                visiting.push(nested.name);
                count += count_visible(nested, visiting);
                visiting.pop();
            }
            _ => count += 1,
        }
    }
    count
}

/// The id of a record that nobody types: assigned when it is created.
pub fn is_technical_id(field: &FieldMeta) -> bool {
    field.id == "id" && !field.editable_only_when_creating && !field.generated_value
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::Value;

    #[test]
    fn the_shared_corpus_of_tab_paths() {
        let path = concat!(env!("CARGO_MANIFEST_DIR"), "/../../../conformance/client/tab-paths.json");
        let corpus: Value = serde_json::from_str(&std::fs::read_to_string(path).unwrap()).unwrap();
        let (mateu, request) = (Mateu::new().build().unwrap(), RequestContext::default());
        let keys = |value: &'_ Value| value.as_array().unwrap().iter().map(|k| k.as_str().map(String::from)).collect::<Vec<_>>();
        for case in corpus["selected"].as_array().unwrap() {
            let drawing =
                keys(&case["ancestors"]).iter().fold(Drawing::new(&mateu, &request, case["path"].as_str().unwrap()), |d, key| d.within_tab(key.as_deref()));
            let own = keys(&case["keys"]);
            let selected = drawing.routed_tab(&own.iter().map(Option::as_deref).collect::<Vec<_>>());
            let at = selected.and_then(|s| own.iter().position(|k| k.as_ref() == Some(&s))).map_or(-1, |i| i as i64);
            assert_eq!(at, case["expected"].as_i64().unwrap(), "{}", case["name"]);
        }
    }
}
