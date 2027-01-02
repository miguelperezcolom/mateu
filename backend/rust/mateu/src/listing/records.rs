//! The page of one record: seen, changed or created, and stored.

use super::columns::{FULL_WIDTH, asking};
use super::erased::{Abilities, Record};
use super::lists::{ON_RECORD, Served};
use super::{NO_LONGER_EXISTS, Offer, id_of};
use crate::Model;
use crate::component::Json;
use crate::core::build::{Node, new_id, obj, on};
use crate::core::confirmed::Unconfirmed;
use crate::core::drawing::{Drawing, RecordMode, is_technical_id};
use crate::core::errors;
use crate::core::increment::Increment;
use crate::core::naming::humanize;
use crate::core::once::Answered;
use crate::core::state::{SEAL, Unread, flattened};
use crate::core::validation::{REQUIRED, is_blank};
use crate::core::view::titled_by_data;
use crate::core::view::wire_action;
use crate::definitions::REST_FETCH;
use crate::effect::{ActionError, Forbidden, UiCommand, UserError};
use crate::meta::{FieldMeta, TypeMeta};
use serde_json::{Value, json};
use std::sync::Mutex;
const FORM: &str = "max-width:900px;margin: auto;";

/// On both buttons of the conflict dialog: what they send closes it too.
pub const FROM_CONFLICT_DIALOG: &str = "_conflictDialog";

/// A number may come back as text; any other version is the one that was sent, or it is not.
fn is_posted_stale(current: &Value, posted: &Value) -> bool {
    let text = |v: &Value| v.as_str().map_or_else(|| v.to_string(), str::to_string);
    let (now, then) = (text(current), text(posted));
    match (now.parse::<f64>(), then.parse::<f64>()) {
        (Ok(now), Ok(then)) => now > then,
        _ => now != then,
    }
}

/// What the drawer says when it closes, for the list to search again.
pub const SAVED_IN_DRAWER: &str = "mateu-crud:saved-in-drawer";
const DRAWER: &str = "crud-edit-drawer";
const DRAWER_FORM: &str = "crud-edit-drawer-form";
/// In the state of the form of a drawer: that it is one, and the record it is of.
const IN_DRAWER: &str = "_inDrawer";
pub const RECORD_ID: &str = "_recordId";
const TAKEN: &str = "A record with that id already exists. Open it to change it, or give this one another id.";

/// Which page of a record, and of which one: none, of a new one.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Form {
    pub mode: RecordMode,
    pub id: Option<String>,
    /// The page of the record is its form.
    pub in_place: bool,
    /// It has what the browser posted.
    pub touched: bool,
    /// It is in a drawer, over the list.
    pub in_drawer: bool,
}

impl Form {
    pub fn new() -> Self {
        Self { mode: RecordMode::New, id: None, in_place: false, touched: false, in_drawer: false }
    }
    pub fn of(mode: RecordMode, id: &str) -> Self {
        Self { mode, id: Some(id.into()), in_place: false, touched: false, in_drawer: false }
    }
}

/// `posted` without the fields the form did not let the user write.
fn written(drawing: &Drawing, record: &TypeMeta, posted: &Json) -> Json {
    let creating = drawing.mode == Some(RecordMode::New);
    let shut = |f: &&FieldMeta| {
        let by_mode = match drawing.mode {
            Some(RecordMode::New) => f.hidden_in_create || is_technical_id(f),
            _ => f.hidden_in_editor || f.id == "id",
        };
        by_mode || f.always_hidden() || f.generated_value || f.version && creating || (f.editable_only_when_creating && !creating)
    };
    let shut: Vec<&str> = record.fields.iter().filter(shut).map(|f| f.id).collect();
    let is_shut = |key: &str| shut.contains(&key.split('-').next().unwrap_or(key));
    posted.iter().filter(|(k, _)| !is_shut(k)).map(|(k, v)| (k.clone(), v.clone())).collect()
}

impl<'a> Served<'a> {
    pub fn drawing_of(&self, form: &Form) -> Drawing<'a> {
        let mut drawing = self.drawing();
        (drawing.mode, drawing.touched) = (Some(form.mode), form.touched);
        drawing.record = Some(format!("{}/{}", self.meta.name, form.id.as_deref().unwrap_or("new")));
        drawing
    }

    /// The record as its form is asked for: to see it, or to change it.
    pub async fn find(&self, list: &dyn Model, id: &str, to_edit: bool) -> Result<Option<Record>, ActionError> {
        let facets = list.facets();
        match (facets.crud, facets.navigable, facets.editable) {
            (Some(crud), ..) => crud.get(id).await,
            (None, Some(view), edit) if !to_edit || edit.is_none() => view.view(id).await,
            (None, _, Some(edit)) => edit.edit(id).await,
            _ => Ok(None),
        }
    }

    /// The record a creation form starts from: its parent's, whatever its own fields say.
    pub async fn blank(&self, list: &dyn Model) -> Result<Record, ActionError> {
        let facets = list.facets();
        let mut record = match (facets.crud, facets.creatable) {
            (Some(crud), _) => crud.new_record(),
            (None, Some(create)) => create.creation_form().await?,
            (None, None) => return Err(Forbidden(format!("{} creates no records", self.meta.name)).into()),
        };
        self.put_under_its_parent(&mut *record);
        Ok(record)
    }

    fn put_under_its_parent(&self, record: &mut dyn Model) {
        for (name, value) in self.params.iter().chain(&self.scope) {
            if let Some(field) = record.field_mut(name) {
                field.assign(value);
            }
        }
    }

    /// The record of the request, with what the user wrote in its form.
    pub async fn on_screen(&self, list: &dyn Model, form: &Form, posted: &Json) -> Result<(Record, Vec<Unread>), ActionError> {
        let mut record = match &form.id {
            Some(id) => self.find(list, id, form.mode == RecordMode::Edit).await?.ok_or_else(|| UserError::new(NO_LONGER_EXISTS))?,
            None => self.blank(list).await?,
        };
        if form.mode == RecordMode::View {
            return Ok((record, vec![]));
        }
        let drawing = self.drawing_of(form);
        let posted = written(&drawing, record.meta(), posted);
        let unread = drawing.bind_record(&mut *record, &posted, form.id.is_none())?;
        Ok((record, unread))
    }

    /// Whether the request comes from the form of a drawer.
    pub fn is_from_drawer(&self) -> bool {
        self.edits_in_drawer() && self.ex.rq.component_state.get(IN_DRAWER) == Some(&Value::Bool(true))
    }

    /// Closes the drawer; the list under it was never left.
    pub fn close_drawer(&self) -> Increment {
        let target = &self.ex.rq.initiator;
        [UiCommand::close_modal(), UiCommand::mark_as_clean()].iter().map(|c| Increment::command(c.wire(target))).fold(Increment::default(), Increment::and)
    }

    /// Stores what the form has. In a drawer, what goes wrong is said in it, with what the user wrote.
    pub async fn save(&self, list: &dyn Model, form: &Form, posted: &Json) -> Result<Increment, ActionError> {
        let mut conflict = false;
        let saved = self.stored(list, form, posted, &mut conflict).await;
        if conflict {
            // Nothing was stored: a repeat is asked again, and a drawer stays.
            self.ex.once.failed();
            return saved;
        }
        if !form.in_drawer {
            return saved;
        }
        let target = &self.ex.rq.initiator;
        let error = match saved {
            Ok(_) => {
                let closed = UiCommand::close_modal_with(SAVED_IN_DRAWER, Value::Null);
                let commands = [UiCommand::mark_as_clean(), closed].iter().map(|c| Increment::command(c.wire(target))).fold(self.done("Saved"), Increment::and);
                return Ok(commands);
            }
            Err(passed) if passed.find::<Forbidden>().is_some() || passed.0.is::<Answered>() || passed.0.is::<Unconfirmed>() => return Err(passed),
            Err(error) => error,
        };
        self.ex.once.failed();
        // It cannot be drawn again when the record is gone.
        let Ok((record, unread)) = self.on_screen(list, form, posted).await else { return Err(error) };
        let said = errors::increment(self.ex.mateu, &error, &self.ex.rq.action_id, self.ex.request);
        let why = said.messages.first().and_then(|m| m["text"].as_str()).unwrap_or("The record could not be saved").to_string();
        let mut again = self.draw_form(list, &*record, &Form { touched: true, ..form.clone() }).await?;
        let content = &mut again.fragments[0]["component"]["metadata"]["content"];
        for key in unread.iter().map(|u| &u.key).filter(|key| !key.contains('[')) {
            content["initialData"][key] = posted.get(key).cloned().unwrap_or_default();
        }
        let notice = json!({"text": why, "theme": "danger", "fullWidth": true});
        if let Some(children) = content["children"].as_array_mut() {
            children.insert(0, Node::new("Notice", notice).id("crud-drawer-error").done());
        }
        Ok(again.and(Increment::command(UiCommand::announce_assertive(why).wire(target))))
    }

    async fn stored(&self, list: &dyn Model, form: &Form, posted: &Json, conflict: &mut bool) -> Result<Increment, ActionError> {
        let facets = list.facets();
        let creating = form.id.is_none();
        // Who asks may store it: a repeat has the first answer, and not that the record is already there.
        self.ex.about_to_run(Some(self.meta), &[if creating { "create" } else { "save" }, &self.ex.rq.action_id]).await?;
        // The version: what the browser posts only says whether the user saw the latest. The record is saved from the
        // stored one. A `Crud` moves it forward here; an `Editable`'s `save` moves it itself.
        let was = match &form.id {
            Some(id) => self.find(list, id, true).await?,
            None => None,
        };
        let version = match (&was, facets.crud.is_some() || facets.editable.is_some()) {
            (Some(was), true) => was.meta().fields.iter().find(|f| f.version).map(|f| f.id),
            _ => None,
        };
        let mut unversioned = posted.clone();
        version.map(|v| unversioned.remove(v));
        let (mut record, unread) = self.on_screen(list, form, &unversioned).await?;
        let opened_as = version.and_then(|v| was.as_ref()?.field_values(&[v]).pop().map(|(_, stored)| (v, stored)));
        if let Some((v, now)) = &opened_as
            && let Some(then) = posted.get(*v).filter(|then| !then.is_null())
            && self.ex.rq.parameter("_forceOverwrite") != Some("true")
            && self.ex.rq.parameters.get("_forceOverwrite") != Some(&Value::Bool(true))
            && !now.is_null()
            && is_posted_stale(now, then)
        {
            *conflict = true;
            return Ok(self.conflict_dialog());
        }
        // With another id it would be written over the record that has it.
        if let (Some(crud), Some(was)) = (facets.crud, &was)
            && let Some(chosen) = crud.id_of(&*record)
            && crud.id_of(&**was).as_ref() != Some(&chosen)
            && crud.get(&chosen).await?.is_some()
        {
            return Err(UserError::new(TAKEN).into());
        }
        let stored = was.map(|r| r.field_values(&self.parent_names()));
        if let Some(crud) = facets.crud.filter(|_| creating)
            && let Some(chosen) = crud.id_of(&*record)
            && crud.get(&chosen).await?.is_some()
        {
            self.ensure_not_of_another(list, &chosen, false).await?;
            return Err(if crud.can_edit() { UserError::new(TAKEN).into() } else { Forbidden(format!("{} changes no records", self.meta.name)).into() });
        }
        if let Some(id) = facets.creatable.filter(|_| creating).and_then(|_| id_of(&*record)) {
            self.ensure_not_of_another(list, &id, false).await?;
        }
        let drawing = self.drawing_of(form);
        let empty = format!(": {}", drawing.t(REQUIRED));
        let broken = drawing.violations(&*record, &unread);
        let missing: Vec<&str> = broken.iter().filter_map(|b| b.strip_suffix(&empty)).collect();
        if !missing.is_empty() {
            return Err(UserError::new(format!("{}: {}", drawing.t("Please fill"), missing.join(", "))).into());
        }
        if !broken.is_empty() {
            return Err(UserError::new(broken.join("; ")).into());
        }
        self.put_under_its_parent(&mut *record);
        // Opening a record under another parent does not move it there.
        for (name, value) in stored.into_iter().flatten().filter(|(_, v)| !is_blank(v)) {
            if let Some(field) = record.field_mut(&name) {
                field.assign(&value);
            }
        }
        if facets.crud.is_some()
            && let Some((v, now)) = &opened_as
            && let Some(now) = now.as_i64()
            && let Some(field) = record.field_mut(v)
        {
            field.assign(&json!(now + 1));
        }
        let mut next = self.base.clone();
        match (facets.crud, facets.editable, facets.creatable) {
            (Some(crud), ..) => crud.save(record).await?,
            (None, Some(edit), _) if !creating => {
                let editor = record.meta();
                if let Some(id) = edit.save(record).await? {
                    next = self.at(&id);
                }
                if let (Some((v, was)), Some(id)) = (&opened_as, &form.id) {
                    self.warn_of_a_version_that_stays(list, editor, id, v, was).await;
                }
            }
            (None, _, Some(create)) => create.create(record).await?,
            _ => return Err(Forbidden(format!("{} stores no records", self.meta.name)).into()),
        }
        if creating && Abilities::of(list).create == Offer::On {
            let saved = json!({
                "variant": "success", "position": "middle", "title": "", "text": drawing.t("Saved"), "duration": 10000,
                "undoLabel": drawing.t("Add another"), "undoActionId": "new", "undoParameters": {},
            });
            return Ok(self.go(&next).and(Increment::message(saved)));
        }
        Ok(self.go(&next).and(self.done("Saved")))
    }

    /// Reload (discard my changes) or Overwrite (mine win): Java's `OptimisticLock.conflictDialog`.
    fn conflict_dialog(&self) -> Increment {
        let drawing = self.drawing();
        let button = |label: &str, id: &str, style: Option<&str>, parameters: Value| {
            Node::new("Button", json!({"label": drawing.t(label), "actionId": id, "buttonStyle": style, "parameters": parameters})).done()
        };
        let text = "This record changed while you were editing it. Reload to see the changes (losing yours) or overwrite them with your version.";
        let buttons = Node::new("HorizontalLayout", json!({}))
            .style("justify-content: flex-end; gap: 0.5rem;")
            .children(vec![
                button("Reload", "cancel-edit", None, json!({FROM_CONFLICT_DIALOG: true})),
                button("Overwrite", "save", Some("primary"), json!({FROM_CONFLICT_DIALOG: true, "_forceOverwrite": true})),
            ])
            .done();
        let content = Node::new("VerticalLayout", json!({})).children(vec![Node::new("Text", json!({"text": drawing.t(text)})).done(), buttons]).done();
        let props = json!({"headerTitle": drawing.t("Modified by another user"), "width": "30rem", "content": content});
        let dialog = Node::new("Dialog", props).id(&new_id()).done();
        Increment::fragment(json!({"targetComponentId": self.ex.rq.initiator, "component": dialog, "action": "Add"}))
    }

    /// Said once per editor: a version its own save does not move forward guards nothing.
    async fn warn_of_a_version_that_stays(&self, list: &dyn Model, editor: &'static TypeMeta, id: &str, field: &str, was: &Value) {
        static LOOKED_AT: Mutex<Vec<usize>> = Mutex::new(Vec::new());
        {
            let mut seen = LOOKED_AT.lock().unwrap_or_else(|e| e.into_inner());
            let key = std::ptr::from_ref(editor) as usize;
            if seen.contains(&key) {
                return;
            }
            seen.push(key);
        }
        if let Ok(Some(after)) = self.find(list, id, true).await
            && after.field_values(&[field]).first().is_some_and(|(_, now)| now == was)
        {
            self.ex.mateu.log(&format!(
                "{} saved a {} and its version '{field}' is still {was}: move it forward in save, or two people editing the same record overwrite each other",
                self.meta.name, editor.name
            ));
        }
    }

    fn parent_names(&self) -> Vec<&str> {
        self.params.keys().chain(self.scope.keys()).map(String::as_str).collect()
    }

    fn form_buttons(&self, drawing: &Drawing, list: &dyn Model, form: &Form) -> (Vec<Value>, Vec<Value>) {
        let button = |label: &str, id: &str, style: Option<&str>| {
            Value::from(obj(json!({"type": "Button", "label": drawing.t(label), "actionId": id, "buttonStyle": style})))
        };
        let plain = |id: &str, validates: bool| json!({"id": id, "validationRequired": validates});
        match form.mode {
            RecordMode::View => {
                let (mut buttons, mut actions) = (vec![], vec![]);
                for action in drawing.offered(self.meta, |a| a.view_toolbar_button.is_some()) {
                    let marker = action.view_toolbar_button.clone().unwrap_or_default();
                    let id = format!("{ON_RECORD}{}", action.id);
                    let mut shown = button(&marker.label.unwrap_or_else(|| humanize(action.id)), &id, None);
                    crate::core::header::add_look(&mut shown, action);
                    buttons.push(shown);
                    actions.push(asking(&id, action, marker.confirmation_required, None));
                }
                // Beside the list there is no way back to it to offer.
                if !self.meta.split_crud {
                    buttons.push(button("Back to list", "cancel-view", Some("tertiary")));
                }
                actions.push(plain("cancel-view", false));
                if Abilities::of(list).edit {
                    buttons.push(button("Edit", "edit", None));
                    actions.push(plain("edit", false));
                }
                (buttons, actions)
            }
            mode => {
                let (cancel, save) = if mode == RecordMode::Edit { ("cancel-edit", "save") } else { ("cancel-new", "create") };
                let label = if form.in_place { "Reload" } else { "Cancel" };
                let mut buttons = vec![button(label, cancel, Some("tertiary")), button("Save", save, Some("primary"))];
                if self.meta.split_crud && mode == RecordMode::New {
                    buttons.remove(0);
                }
                (buttons, vec![plain(cancel, false), plain(save, true)])
            }
        }
    }

    pub async fn draw_form(&self, list: &dyn Model, record: &dyn Model, form: &Form) -> Result<Increment, ActionError> {
        let mut drawing = self.drawing_of(form);
        self.ex.with_lists(&mut drawing, record).await?;
        let meta = record.meta();
        drawing.owners = vec![meta];
        let viewing = form.mode == RecordMode::View;
        let title = drawing.title_of(record);
        let (mut toolbar, buttons) = self.form_buttons(&drawing, list, form);
        let mut actions = drawing.member_actions(record).into_actions();
        actions.extend(buttons);
        let mut footer = vec![];
        if viewing && self.meta.is_of_a_navigable_list(list) {
            let mut own = vec![];
            let mut toolbar_supplied = vec![];
            // What the record supplies wins over its #[toolbar] methods; a button naming a method of it runs it.
            let supplied = record.hooks().toolbar();
            for button in supplied.iter().flatten() {
                let mut button = Value::from(drawing.supplied_button(button));
                let named = button["actionId"].as_str().unwrap_or_default().to_string();
                let action = meta.actions.iter().find(|a| a.id == named);
                let id = if action.is_some() { format!("{ON_RECORD}{named}") } else { named };
                button["actionId"] = id.clone().into();
                actions.push(wire_action(&id, action, false).into());
                toolbar_supplied.push(button);
            }
            let methods = if supplied.is_some() { vec![] } else { drawing.page_buttons(record, true) };
            for (action, mut button) in methods {
                let id = format!("{ON_RECORD}{}", action.id);
                button["actionId"] = id.clone().into();
                actions.push(wire_action(&id, Some(action), false).into());
                own.push((action, button));
            }
            // After the list's own, before the way back.
            let mut own = drawing.grouped(own, true);
            own.extend(toolbar_supplied);
            let at = toolbar.iter().position(|b| b["actionId"] == "cancel-view" || b["actionId"] == "edit").unwrap_or(toolbar.len());
            toolbar.splice(at..at, own);
            // With no edit form this page is the only one a button has: it runs on the record.
            let only_here = !Abilities::of(list).edit;
            let mut plain = drawing.page_buttons(record, false);
            for (action, button) in &mut plain {
                let id = if only_here && action.rest_action.is_none() { format!("{ON_RECORD}{}", action.id) } else { action.id.to_string() };
                button["actionId"] = id.clone().into();
                actions.push(wire_action(&id, Some(action), false).into());
            }
            footer = drawing.grouped(plain, false);
        }
        if drawing.asks_the_server(record) {
            actions.push(json!({"id": REST_FETCH, "validationRequired": false}));
        }
        let banners = drawing.banners(record);
        let props = json!({
            "banners": (!banners.is_empty()).then_some(banners),
            "title": title, "toolbar": toolbar, "buttons": (!footer.is_empty()).then_some(footer), "titleIsText": on(titled_by_data(record)), "toc": on(meta.toc || self.meta.toc),
        });
        // A record made of components is drawn as they are (its forms stay forms), and what they name runs on it.
        let tree = record.hooks().component().filter(|_| viewing && self.meta.is_of_a_navigable_list(list));
        let children = match &tree {
            Some(tree) => vec![drawing.map_component(tree)],
            None => drawing.form_cards(record, viewing),
        };
        let page = Node::new("Page", props).children(children).style(FORM).done();
        let mut initial = drawing.state_of(record);
        if let Some(seal) = drawing.sealed(record).filter(|_| !viewing) {
            initial.insert(SEAL.into(), seal.into());
        }
        let state = flattened(&initial, meta);
        if form.in_drawer {
            initial = state.clone();
            initial.insert(IN_DRAWER.into(), true.into());
            initial.extend(form.id.as_ref().map(|id| (RECORD_ID.to_string(), id.as_str().into())));
        }
        let mut component = obj(json!({
            "type": "ServerSide", "id": if form.in_drawer { DRAWER_FORM.into() } else { new_id() }, "serverSideType": self.meta.name, "route": self.route_of(form), "children": [page],
            "style": FULL_WIDTH, "initialData": initial, "actions": actions, "triggers": [], "rules": drawing.rules(record),
            "pageWidth": meta.page_width.as_ref().or(self.meta.page_width.as_ref()), "pageType": if viewing { "detail" } else { "form" },
            "confirmOnNavigationIfDirty": on(!viewing || meta.confirm_on_navigation_if_dirty), "validations": if viewing { vec![] } else { drawing.client_validations(record) },
        }));
        let labels = drawing.lookup_labels(record);
        if form.in_drawer {
            component.insert("data".into(), labels.clone().map_or(Value::Null, Value::from));
            component = obj(component.into());
            let header = if viewing { title.clone() } else { drawing.t(if form.id.is_some() { "Edit" } else { "New" }) };
            let props = json!({"id": DRAWER, "headerTitle": header, "width": "36rem", "modeless": on(self.meta.split_crud), "initialData": component["initialData"], "content": component});
            let drawer = Node::new("Drawer", props).id(DRAWER).done();
            // With the id of the one that is open, it takes its place.
            let fragment = json!({"targetComponentId": self.ex.rq.initiator, "component": drawer, "data": labels, "action": "Add"});
            return Ok(Increment::fragment(fragment));
        }
        Ok(self.shown(&title, component.into(), Some(state), labels))
    }

    fn route_of(&self, form: &Form) -> String {
        match (&form.id, form.mode) {
            (Some(id), RecordMode::Edit) if !form.in_place => format!("{}/edit", self.at(id)),
            (Some(id), _) => self.at(id),
            (None, _) => self.at("new"),
        }
    }

    /// A record that is not there: never a blank form, which looks like a record.
    pub fn not_found(&self, id: &str) -> Increment {
        let drawing = self.drawing();
        let title = format!("{}: {id}", drawing.t("Not found"));
        let props = json!({
            "title": title, "message": drawing.t("It may have been deleted, or the link is wrong."), "backRoute": self.base,
            "backLabel": drawing.t("Go back"),
        });
        self.shown(&title, Node::new("NotFound", props).id("not-found").done(), None, None)
    }
}

trait Values {
    fn field_values(&self, names: &[&str]) -> Vec<(String, Value)>;
}
impl Values for Record {
    fn field_values(&self, names: &[&str]) -> Vec<(String, Value)> {
        names.iter().filter_map(|n| Some((n.to_string(), self.field(n)?.to_wire()))).collect()
    }
}
