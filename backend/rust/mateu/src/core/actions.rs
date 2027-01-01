//! The ids of the actions: the method's name in camelCase on the wire, and as it is written wherever Rust names one.

use super::increment::Increment;
use super::naming::action_id;
use crate::Mateu;
use crate::component::Component;
use crate::meta::TypeMeta;
use serde_json::Value;

/// The ids of Mateu's own that an application may give a component of its own.
const BUILT_IN: [&str; 8] = ["search", "new", "edit", "view", "save", "create", "delete", "cancel"];

impl Mateu {
    /// `open_figure` as the browser has to say it, `openFigure`, when that is the method there is.
    pub(crate) fn action_named(&self, id: &str) -> Option<String> {
        if id.starts_with('_') || !id.contains('_') {
            return None;
        }
        // `action-on-view-open_figure`: only the last part is a name.
        let (before, name) = id.rfind('-').map_or(("", id), |at| id.split_at(at + 1));
        let wire = action_id(name);
        (!self.registry().has_method(name) && self.registry().has_method(&wire)).then(|| format!("{before}{wire}"))
    }

    /// Every action id an answer gives, as the wire has it. What is data is left alone.
    pub(crate) fn name_the_actions(&self, answer: &mut Increment) {
        for fragment in &mut answer.fragments {
            if let Some(component) = fragment.get_mut("component") {
                self.name_in(component);
            }
        }
        answer.commands.iter_mut().for_each(|c| self.name_in(c));
        answer.messages.iter_mut().for_each(|m| self.name_in(m));
    }

    fn name_in(&self, value: &mut Value) {
        match value {
            Value::Array(items) => items.iter_mut().for_each(|v| self.name_in(v)),
            Value::Object(members) => {
                for (key, value) in members {
                    match value {
                        Value::String(id) if key == "actionId" || key.ends_with("ActionId") => {
                            if let Some(named) = self.action_named(id) {
                                *id = named;
                            }
                        }
                        _ if matches!(key.as_str(), "initialData" | "state" | "rows") => {}
                        value => self.name_in(value),
                    }
                }
            }
            _ => {}
        }
    }

    /// Says, once, that a component of a screen names an action that no method has: using it would do nothing.
    pub(crate) fn warn_of_unknown_actions<'c>(&self, page: &TypeMeta, components: impl Iterator<Item = &'c Component>) {
        for id in components.flat_map(Component::action_ids) {
            let wire = self.action_named(&id).unwrap_or_else(|| id.clone());
            let own = wire.starts_with('_') || wire.contains(['-', '*']) || BUILT_IN.contains(&wire.as_str());
            if !own && !self.registry().has_method(&wire) {
                self.warn_once(&format!("action#{}#{id}", page.name), &unknown(page, &id));
            }
        }
    }

    /// The same for the ids the screens declare, when they are put together.
    pub(crate) fn warn_of_declared_actions(&self) {
        for page in self.registry().types() {
            let triggers = page.trigger.iter().flat_map(|t| [Some(&t.action), t.called_action.as_ref()]).flatten();
            let fields = page.fields.iter().flat_map(|f| {
                let buttons = f.field_action.iter().map(|a| &a.method);
                buttons.chain(f.on_row_selected.iter().map(|s| &s.method)).chain(f.notice.iter().filter_map(|n| n.action_id.as_ref()))
            });
            let declared = triggers.chain(page.subscribe_to.iter().map(|s| &s.action)).chain(fields);
            for id in declared.chain(page.auto_save.iter().filter_map(|s| s.action.as_ref())) {
                let wire = action_id(id);
                if !id.is_empty() && !BUILT_IN.contains(&wire.as_str()) && !self.registry().has_method(&wire) {
                    self.warn_once(&format!("action#{}#{id}", page.name), &unknown(page, id));
                }
            }
        }
    }
}

fn unknown(page: &TypeMeta, id: &str) -> String {
    format!("{}: it names the action '{id}', and no method has that id: nothing happens when it is used", page.name)
}
