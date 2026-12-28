//! The page of one record: seen, changed or created, and stored.

use super::columns::{FULL_WIDTH, asking};
use super::erased::{Abilities, Record};
use super::lists::{ON_RECORD, Served};
use super::{NO_LONGER_EXISTS, Offer, id_of};
use crate::Model;
use crate::component::Json;
use crate::core::build::{Node, new_id, obj, on};
use crate::core::drawing::{Drawing, RecordMode, is_technical_id};
use crate::core::increment::Increment;
use crate::core::naming::humanize;
use crate::core::state::{SEAL, Unread, flattened};
use crate::core::validation::{REQUIRED, is_blank};
use crate::core::view::{title_of, titled_by_data};
use crate::effect::{ActionError, Forbidden, UserError};
use crate::meta::{FieldMeta, TypeMeta};
use serde_json::{Value, json};

const FORM: &str = "max-width:900px;margin: auto;";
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
}

impl Form {
    pub fn new() -> Self {
        Self { mode: RecordMode::New, id: None, in_place: false, touched: false }
    }
    pub fn of(mode: RecordMode, id: &str) -> Self {
        Self { mode, id: Some(id.into()), in_place: false, touched: false }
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

    pub async fn save(&self, list: &dyn Model, form: &Form, posted: &Json) -> Result<Increment, ActionError> {
        let facets = list.facets();
        let creating = form.id.is_none();
        let (mut record, unread) = self.on_screen(list, form, posted).await?;
        let was = match &form.id {
            Some(id) => self.find(list, id, true).await?,
            None => None,
        };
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
        let mut next = self.base.clone();
        match (facets.crud, facets.editable, facets.creatable) {
            (Some(crud), ..) => crud.save(record).await?,
            (None, Some(edit), _) if !creating => {
                if let Some(id) = edit.save(record).await? {
                    next = self.at(&id);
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
                buttons.push(button("Back to list", "cancel-view", Some("tertiary")));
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
                (vec![button(label, cancel, Some("tertiary")), button("Save", save, Some("primary"))], vec![plain(cancel, false), plain(save, true)])
            }
        }
    }

    pub async fn draw_form(&self, list: &dyn Model, record: &dyn Model, form: &Form) -> Result<Increment, ActionError> {
        let mut drawing = self.drawing_of(form);
        self.ex.with_lists(&mut drawing, record).await?;
        let meta = record.meta();
        drawing.owners = vec![meta];
        let viewing = form.mode == RecordMode::View;
        let title = drawing.t(&title_of(record));
        let (toolbar, buttons) = self.form_buttons(&drawing, list, form);
        let mut actions = drawing.member_actions(record).into_actions();
        actions.extend(buttons);
        let props = json!({
            "title": title, "toolbar": toolbar, "titleIsText": on(titled_by_data(record)), "toc": on(meta.toc || self.meta.toc),
        });
        let page = Node::new("Page", props).children(drawing.form_cards(record, viewing)).style(FORM).done();
        let mut initial = drawing.state_of(record);
        if let Some(seal) = drawing.sealed(record).filter(|_| !viewing) {
            initial.insert(SEAL.into(), seal.into());
        }
        let state = flattened(&initial, meta);
        let component = obj(json!({
            "type": "ServerSide", "id": new_id(), "serverSideType": self.meta.name, "route": self.route_of(form), "children": [page],
            "style": FULL_WIDTH, "initialData": initial, "actions": actions, "triggers": [], "rules": drawing.rules(record),
            "pageWidth": meta.page_width.as_ref().or(self.meta.page_width.as_ref()), "pageType": if viewing { "detail" } else { "form" },
            "confirmOnNavigationIfDirty": on(!viewing), "validations": if viewing { vec![] } else { drawing.client_validations(record) },
        }));
        Ok(self.shown(&title, component.into(), Some(state), drawing.lookup_labels(record)))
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
