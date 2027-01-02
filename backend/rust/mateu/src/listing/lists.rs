//! From a request to the list it is for, and what is done of it.

use super::columns::HISTORY;
use super::erased::Abilities;
use super::export::{MAX_ROWS, format_of};
use super::islands::Island;
use super::records::{FROM_CONFLICT_DIALOG, Form, RECORD_ID};
use super::search::wire_row;
use super::{Offer, id_in, text_of};
use crate::Model;
use crate::component::Json;
use crate::core::access;
use crate::core::build::obj;
use crate::core::drawing::{Drawing, RecordMode};
use crate::core::fields::NESTED_ACTION;
use crate::core::increment::Increment;
use crate::core::naming::action_id;
use crate::core::registry::normalize_route;
use crate::core::request::{Answer, Exchange};
use crate::core::rows;
use crate::core::sync::{Outcome, assign};
use crate::core::view::has_row_buttons;
use crate::definitions::{REST_FETCH, button_of_a_record, field_in, of_a_list, options_of_a_record, query_of};
use crate::effect::{ActionError, Effect, Forbidden, Record, UiCommand, UserError};
use crate::meta::TypeMeta;
use serde_json::{Value, json};
use std::sync::Arc;

pub const BULK: &str = "action-on-row-";
pub const ON_RECORD: &str = "action-on-view-";
/// What makes a list search again with its own filters.
pub const LISTING_CHANGED: &str = "mateu-crud:listing-changed";
const SELECTED: &str = "crud_selected_items";
/// As many as an export has.
const MAX_SELECTED: usize = MAX_ROWS;

/// Asked before any page is made: a route or an action of a list is answered here.
pub async fn before(exchange: Exchange<'_>) -> Answer {
    match Served::of(exchange)? {
        Some(list) => list.run().await.map(Some),
        None => Ok(None),
    }
}

/// A list where a request finds it.
#[derive(Clone)]
pub struct Served<'a> {
    pub ex: Exchange<'a>,
    pub meta: &'static TypeMeta,
    /// Its own route: its records are under it.
    pub base: String,
    /// What the route says the list is about: the parameters of every page it is under.
    pub params: Json,
    /// What the page that embeds it says it is about, as it was sealed.
    pub scope: Json,
    /// Its place in a page that embeds it.
    pub island: Option<Island>,
    /// The titles already on the screen.
    pub titles: Vec<String>,
    /// Its records are changed, and there is no page to see them.
    pub only_changed: bool,
}

/// What of a list a route names.
enum At {
    List,
    Record(Form),
}

impl<'a> Served<'a> {
    pub fn new(ex: Exchange<'a>, meta: &'static TypeMeta, base: &str) -> Self {
        let base = format!("/{}", normalize_route(base));
        let list = (meta.create)();
        let facets = list.facets();
        let only_changed = facets.crud.is_none() && facets.editable.is_some() && facets.navigable.is_none();
        Self { ex, meta, base, params: Json::new(), scope: Json::new(), island: None, titles: vec![], only_changed }
    }

    fn of(ex: Exchange<'a>) -> Result<Option<Self>, ActionError> {
        let (registry, rq) = (ex.mateu.registry(), ex.rq);
        if let Some(list) = Self::in_a_page(ex)? {
            return Ok(Some(list));
        }
        let named = rq.server_side_type.as_deref().and_then(|n| registry.by_name(n).or_else(|| registry.part(n)));
        if let Some(page) = named.or_else(|| ex.routed()).filter(|p| p.is_list())
            && let Some(place) = ex.place_of(page)
        {
            let mut list = Self::new(ex, page, &place.path);
            (list.params, list.titles) = (place.parameters, place.titles);
            return Ok(Some(list));
        }
        let under = registry.resolve_by_prefix(&rq.route).filter(|(page, _)| page.is_list() && named.is_none_or(|n| n.is(page)));
        if let Some((page, prefix)) = under {
            let mut list = Self::new(ex, page, &prefix);
            list.params = registry.at(&prefix).map(|(_, params)| params).unwrap_or_default();
            return Ok(Some(list));
        }
        let Some(page) = named.filter(|n| n.is_list()) else { return Ok(None) };
        let Some(route) = &page.route else {
            return Err(Forbidden(format!("{} has no address: only the page that embeds it opens it", page.name)).into());
        };
        Ok(Some(Self::new(ex, page, route)))
    }

    pub fn drawing(&self) -> Drawing<'a> {
        let mut drawing = self.ex.drawing();
        drawing.scope = self.params.clone();
        drawing
    }

    /// Whether its records are created and changed over it.
    pub fn edits_in_drawer(&self) -> bool {
        self.meta.edit_in_drawer || self.meta.split_crud || self.only_changed || self.island.as_ref().is_some_and(|i| i.in_drawer)
    }

    pub fn hides(&self, title: &str) -> bool {
        self.island.is_some() || self.titles.iter().any(|t| t.trim().eq_ignore_ascii_case(title.trim()))
    }

    /// The route a list is drawn for: its own when it has records to open.
    pub fn shown_at(&self, records: bool) -> String {
        if records { self.base.clone() } else { self.ex.rq.consumed_route.clone().unwrap_or_else(|| "_empty".into()) }
    }

    pub fn at(&self, id: &str) -> String {
        format!("{}/{id}", self.base.trim_end_matches('/'))
    }

    fn place(&self) -> At {
        let path = format!("/{}", self.ex.rq.path());
        let inner = self.island.as_ref().map(|i| i.inner.as_str()).or(path.strip_prefix(self.base.trim_end_matches('/')));
        let rest = inner.and_then(|r| r.strip_prefix('/')).unwrap_or_default();
        let mut segments = rest.split('/').map(crate::core::registry::decoded);
        match (segments.next().filter(|s| !s.is_empty()), segments.next().as_deref()) {
            (None, _) => At::List,
            (Some(new), None) if new == "new" => At::Record(Form::new()),
            (Some(id), Some("edit")) => At::Record(Form::of(RecordMode::Edit, &id)),
            (Some(id), _) => At::Record(Form::of(RecordMode::View, &id)),
        }
    }

    fn refused(&self) -> ActionError {
        Forbidden(format!("the address of a record of {} is not for the caller", self.meta.name)).into()
    }

    /// Refuses a record whose address is closed to the caller. A store may find record 7 under 07: its own id counts.
    pub async fn ensure_reachable(&self, list: &dyn Model, id: &str, edits: bool) -> Result<(), ActionError> {
        if !self.ex.opens_record(self.meta, &self.base, id, edits) {
            return Err(self.refused());
        }
        self.ensure_not_of_another(list, id, edits).await
    }

    /// The same for an id that may be of no record yet: only one that is there counts.
    pub async fn ensure_not_of_another(&self, list: &dyn Model, id: &str, edits: bool) -> Result<(), ActionError> {
        if !self.ex.closes_something() {
            return Ok(());
        }
        // A store that fails says so when it is asked for the record itself.
        let Ok(Some(record)) = self.find(list, id, false).await else { return Ok(()) };
        let own = list.facets().crud.map_or_else(|| super::id_of(&*record), |c| c.id_of(&*record));
        let open = |id: &str| self.ex.opens_record(self.meta, &self.base, id, edits);
        if open(id) && own.is_none_or(|own| open(&own)) { Ok(()) } else { Err(self.refused()) }
    }

    pub fn ensure_may_create(&self) -> Result<(), ActionError> {
        if self.ex.opens_new(self.meta, &self.base) { Ok(()) } else { Err(self.refused()) }
    }

    /// Every record a request names, wherever it does.
    fn named(&self) -> Vec<String> {
        let rq = self.ex.rq;
        let none = Json::new();
        let initiator = rq.parameters.get("initiatorState").and_then(Value::as_object).unwrap_or(&none);
        let said =
            [rq.component_state.get("_recordId"), rq.component_state.get("id"), rq.parameters.get("id"), initiator.get("_recordId"), initiator.get("id")];
        let mut out: Vec<String> = said.into_iter().flatten().map(text_of).filter(|id| !id.trim().is_empty()).collect();
        out.dedup();
        out
    }

    /// The record a request is about, and whether it is a new one.
    fn which(&self, at: &At) -> (Option<String>, bool) {
        match at {
            At::Record(form) => (form.id.clone(), form.id.is_none()),
            // The user writes the id of a new record in its form: that is not the record it is of.
            At::List if self.is_from_drawer() => {
                let id = self.ex.rq.component_state.get(RECORD_ID).map(text_of).filter(|id| !id.is_empty());
                let is_new = id.is_none();
                (id, is_new)
            }
            At::List => (self.named().into_iter().next(), false),
        }
    }

    /// Before the application's code runs for the page of a record: all the ones the request names have to be open.
    async fn ensure_page_reachable(&self, list: &dyn Model, id: Option<&str>, is_new: bool) -> Result<(), ActionError> {
        let named: Vec<String> = id.map(String::from).into_iter().chain(self.named()).collect();
        if is_new || named.is_empty() {
            self.ensure_may_create()?;
        }
        for id in &named {
            if is_new { self.ensure_not_of_another(list, id, false).await? } else { self.ensure_reachable(list, id, false).await? }
        }
        Ok(())
    }

    pub fn shown(&self, title: &str, component: Value, state: Option<Json>, data: Option<Json>) -> Increment {
        let target = &self.ex.rq.initiator;
        let mut out = Increment::fragment(json!({"targetComponentId": target, "component": component, "state": state, "data": data, "action": "Replace"}));
        if self.island.is_none() {
            out.commands.push(json!({"targetComponentId": target, "type": "SetWindowTitle", "data": title}));
        }
        out
    }

    pub fn go(&self, route: &str) -> Increment {
        let target = &self.ex.rq.initiator;
        let command = |kind: &str, data: Value| Increment::command(json!({"targetComponentId": target, "type": kind, "data": data}));
        command("MarkAsClean", Value::Null).and(command("NavigateTo", route.into()))
    }

    pub fn done(&self, text: &str) -> Increment {
        let text = self.drawing().t(text);
        Increment::message(json!({"variant": "success", "position": "middle", "title": "", "text": text, "duration": 3000}))
    }

    /// The list, about what its route and its page say; nothing of it is the browser's to say.
    pub fn made(&self) -> Box<dyn Model> {
        let mut list = (self.meta.create)();
        // A list on a page of its own takes the query too, like any page; one inside another takes what that one says.
        if self.island.is_none() {
            let who = self.ex.who();
            let mut said = query_of(&self.ex.rq.route);
            said.retain(|name, _| self.meta.field(name).is_some_and(|f| access::may_read(who, f) && access::left_open(who, self.meta, f)));
            let lost = assign(&mut *list, &said);
            self.ex.could_not_read(self.meta, "the query", &lost);
        }
        let mut values = self.params.clone();
        values.extend(self.scope.clone());
        let lost = assign(&mut *list, &values);
        self.ex.could_not_read(self.meta, "its page or its address", &lost);
        list.open(self.ex.request);
        list
    }

    /// What the browser posted, but for what the list is about.
    fn posted(&self) -> Json {
        let mut state = self.ex.rq.component_state.clone();
        state.extend(self.params.iter().chain(&self.scope).map(|(k, v)| (k.clone(), v.clone())));
        state
    }

    async fn run(&self) -> Result<Increment, ActionError> {
        let answer = self.answered().await?;
        let mut answer = match &self.island {
            Some(island) => self.kept_inside(island, answer).await?,
            None => answer,
        };
        // A button of the conflict dialog: whatever it answers, the dialog it was pressed in closes.
        if self.is_from_conflict_dialog() {
            answer.commands.insert(0, UiCommand::close_modal().wire(&self.ex.rq.initiator));
        }
        Ok(answer)
    }

    fn is_from_conflict_dialog(&self) -> bool {
        self.ex.rq.parameters.get(FROM_CONFLICT_DIALOG) == Some(&Value::Bool(true))
    }

    pub async fn answered(&self) -> Result<Increment, ActionError> {
        access::ensure_may_open(self.ex.who(), self.meta)?;
        if let Some(island) = &self.island
            && let Some(why) = &island.without
            && !(self.ex.rq.is_load() && island.inner.is_empty())
        {
            return Ok(self.of_nothing(why));
        }
        self.ex.ensure_open_route(&self.base)?;
        if self.island.is_none() {
            self.ex.ensure_open_page(self.meta)?;
        }
        let mut list = self.made();
        let id = self.ex.rq.action_id.as_str();
        let at = self.place();
        if let At::Record(form) = &at {
            let writes = matches!(id, "save" | "create" | "edit") || (id.is_empty() && form.mode == RecordMode::Edit);
            match &form.id {
                Some(id) => self.ensure_reachable(&*list, id, writes).await?,
                None => self.ensure_may_create()?,
            }
        }
        let state = self.posted();
        if list.facets().audited.is_some() && (id == HISTORY || super::audit::is_of_the_history(self.ex.rq)) {
            return self.history(&*list).await;
        }
        let abilities = Abilities::of(&*list);
        let allowed = |may: bool| if may { Ok(()) } else { Err(ActionError::from(Forbidden(format!("'{id}' on {}", self.meta.name)))) };
        let in_drawer = self.edits_in_drawer() && (matches!(at, At::List) || self.is_from_drawer());
        if let At::Record(form) = &at
            && form.mode == RecordMode::View
            && let Some(answer) = self.of_the_record(&*list, form).await?
        {
            return Ok(answer);
        }
        if let Some(format) = format_of(id) {
            return self.export(&*list, format, &state).await;
        }
        match (id, at) {
            ("", at) => self.page(&*list, abilities, at).await,
            ("search", _) => self.search(&*list, &state).await,
            ("view" | "edit", _) if in_drawer && abilities.edit => {
                let record = id_in(&self.ex.rq.parameters).or_else(|| id_in(&state)).ok_or_else(|| UserError::new(super::NO_LONGER_EXISTS))?;
                self.ensure_reachable(&*list, &record, true).await?;
                let stored = self.find(&*list, &record, true).await?.ok_or_else(|| UserError::new(super::NO_LONGER_EXISTS))?;
                self.draw_form(&*list, &*stored, &Form { in_drawer, ..Form::of(RecordMode::Edit, &record) }).await
            }
            // @split_crud: the record opens beside the list.
            ("view", _) if self.meta.split_crud && abilities.view && list.facets().crud.is_none() => {
                let record = id_in(&self.ex.rq.parameters).or_else(|| id_in(&state)).ok_or_else(|| UserError::new(super::NO_LONGER_EXISTS))?;
                self.ensure_reachable(&*list, &record, false).await?;
                let stored = self.find(&*list, &record, false).await?.ok_or_else(|| UserError::new(super::NO_LONGER_EXISTS))?;
                self.draw_form(&*list, &*stored, &Form { in_drawer: true, ..Form::of(RecordMode::View, &record) }).await
            }
            ("view", _) if abilities.view || abilities.edit => {
                let record = id_in(&self.ex.rq.parameters).or_else(|| id_in(&state)).ok_or_else(|| UserError::new(super::NO_LONGER_EXISTS))?;
                Ok(self.go(&if abilities.view { self.at(&record) } else { format!("{}/edit", self.at(&record)) }))
            }
            ("new", _) => {
                allowed(abilities.create == Offer::On)?;
                self.ensure_may_create()?;
                if in_drawer {
                    return self.draw_form(&*list, &*self.blank(&*list).await?, &Form { in_drawer, ..Form::new() }).await;
                }
                Ok(self.go(&self.at("new")))
            }
            ("edit", At::Record(Form { id: Some(record), .. })) => {
                allowed(abilities.edit)?;
                Ok(self.go(&format!("{}/edit", self.at(&record))))
            }
            // The conflict dialog's Reload: the drawer shows the stored record.
            ("cancel-edit", _) if in_drawer && abilities.edit && self.is_from_conflict_dialog() => {
                let record = state.get(RECORD_ID).map(text_of).filter(|id| !id.is_empty()).or_else(|| id_in(&state));
                let record = record.ok_or_else(|| UserError::new(super::NO_LONGER_EXISTS))?;
                self.ensure_reachable(&*list, &record, true).await?;
                let stored = self.find(&*list, &record, true).await?.ok_or_else(|| UserError::new(super::NO_LONGER_EXISTS))?;
                let drawn = self.draw_form(&*list, &*stored, &Form { in_drawer, ..Form::of(RecordMode::Edit, &record) }).await?;
                Ok(drawn.and(Increment::command(UiCommand::mark_as_clean().wire(&self.ex.rq.initiator))))
            }
            ("cancel-new" | "cancel-view" | "cancel-edit", _) if in_drawer => Ok(self.close_drawer()),
            ("cancel-new" | "cancel-view", _) => Ok(self.go(&self.base)),
            ("cancel-edit", At::Record(Form { id: Some(record), .. })) if abilities.view => Ok(self.go(&self.at(&record))),
            ("cancel-edit", _) => Ok(self.go(&self.base)),
            ("save" | "create", at) => {
                let record = match at {
                    At::Record(form) => form.id,
                    // The address of a drawer is the list's. A change with no record in it is not a new one.
                    At::List if id == "save" && in_drawer => {
                        let named = state.get(RECORD_ID).map(text_of).filter(|id| !id.is_empty()).or_else(|| id_in(&state));
                        Some(named.ok_or_else(|| UserError::new(super::NO_LONGER_EXISTS))?)
                    }
                    // A listing's form can be over the list: then only its state says which record it is.
                    At::List if id == "save" && list.facets().crud.is_none() => id_in(&state),
                    At::List => None,
                };
                allowed(if record.is_some() { abilities.edit } else { abilities.create == Offer::On })?;
                match &record {
                    Some(id) => self.ensure_reachable(&*list, id, true).await?,
                    None => self.ensure_may_create()?,
                }
                let form = Form { in_drawer, ..record.map_or_else(Form::new, |r| Form::of(RecordMode::Edit, &r)) };
                self.save(&*list, &form, &state).await
            }
            ("delete", at) => {
                allowed(abilities.remove == Offer::On)?;
                self.delete(&*list, at, &state).await
            }
            (REST_FETCH, _) if matches!(self.ex.rq.parameter("_sourceKind"), Some("rows" | "action")) && !self.is_of_the_form() => {
                self.asked_elsewhere(&*list, &state).await
            }
            (REST_FETCH, at) => {
                let field = self.ex.rq.parameter("_sourceId").unwrap_or_default();
                let has = |t: &&'static TypeMeta| field_in(t, field).is_some_and(|path| path.last().is_some_and(|f| f.rest_options.is_some()));
                let filters = list.facets().listing.map(|l| l.filters()).filter(has).filter(|_| matches!(at, At::List) && !self.is_from_drawer());
                if filters.is_none() {
                    let (id, is_new) = self.which(&at);
                    self.ensure_page_reachable(&*list, id.as_deref(), is_new).await?;
                }
                let holder = filters.or_else(|| self.meta.records().into_iter().find(has)).unwrap_or(self.meta);
                let said = self.params.iter().chain(&self.scope).map(|(k, v)| (k.clone(), v.clone())).collect();
                let form = match at {
                    At::Record(form) => Some(form),
                    At::List => self.which(&At::List).0.map(|id| Form::of(RecordMode::Edit, &id)),
                };
                let on_screen = match &form {
                    Some(form) if filters.is_none() => Some((self.drawing_of(form), self.on_screen(&*list, form, &state).await?.0)),
                    _ => None,
                };
                let on_screen = on_screen.as_ref().map(|(drawing, record)| (drawing, &**record));
                if self.is_of_the_form() {
                    let on_screen = on_screen.ok_or_else(|| Forbidden(format!("no such call on {}", self.meta.name)))?;
                    return button_of_a_record(self.ex, on_screen, &said, self.params.clone()).await;
                }
                options_of_a_record(self.ex, holder, on_screen, &said, self.params.clone()).await
            }
            (_, at) => self.other(&mut *list, abilities, at, &state).await,
        }
    }

    /// A `#[toolbar]` (`action-on-view-x`) or `#[button]` (`x`) of the record a navigable list shows, run on the record
    /// `view` answers (never on what the request carries). `None`: not one of the record's.
    async fn of_the_record(&self, list: &dyn Model, form: &Form) -> Result<Option<Increment>, ActionError> {
        let (Some(id), Some(view)) = (&form.id, list.facets().navigable.filter(|_| list.facets().crud.is_none())) else { return Ok(None) };
        let asked = self.ex.rq.action_id.as_str();
        let on_toolbar = asked.strip_prefix(ON_RECORD);
        let on_row = asked.strip_prefix(BULK);
        let meta = view.record();
        // A `#[button]` of a record with no edit form is pressed on this page, under the same prefix as the others.
        let editable = Abilities::of(list).edit;
        let name = on_toolbar.or(on_row).unwrap_or(asked);
        let Some(action) = meta.actions.iter().find(|a| a.id == name) else { return Ok(None) };
        let plain = action.button.is_some() && action.toolbar.is_none() && action.for_grid().is_none();
        let own_button = on_row.is_none()
            && match on_toolbar {
                Some(_) => action.toolbar.is_some() || !editable && plain,
                None => plain,
            };
        // The rest are only what is drawn names them, which takes the record to say.
        let may_be_named = on_row.is_some() || on_toolbar.is_some() || action.action.is_some() && action.button.is_none() && action.toolbar.is_none();
        if !own_button && !may_be_named {
            return Ok(None);
        }
        let mut record = self.find(list, id, false).await?.ok_or_else(|| UserError::new(super::NO_LONGER_EXISTS))?;
        let drawing = self.drawing_of(form);
        let supplied = on_toolbar.is_some()
            && record.hooks().toolbar().is_some_and(|bs| bs.iter().any(|b| drawing.supplied_button(b).get("actionId").and_then(Value::as_str) == Some(name)));
        if !own_button && !supplied {
            let drawn = match (on_row, on_toolbar) {
                (Some(_), _) => has_row_buttons(record.meta()),
                (None, None) => {
                    record.meta().fields.iter().any(|f| f.on_row_selected.as_ref().is_some_and(|s| action_id(&s.method) == name))
                        || record.hooks().component().is_some_and(|c| c.action_ids().iter().any(|i| action_id(i) == name))
                }
                _ => false,
            };
            if !drawn {
                return Ok(None);
            }
        }
        let held = drawing.state_of(&*record);
        let effect = self.ex.run_of_list(&drawing, &mut *record, action, &held, None).await?;
        let quiet = is_quiet(&effect);
        let (rest, refresh) = without_refresh(searching_the_list(effect));
        let told = self.ex.answer(&drawing, &*record, rest);
        // A button of its content that only says something leaves the page as it is.
        let content = !own_button && !supplied && on_row.is_none();
        if !refresh && (!quiet || content) {
            return Ok(Some(told));
        }
        // With only something to say, the record is shown again, as it is stored.
        if !refresh && let Some(stored) = self.find(list, id, false).await? {
            record = stored;
        }
        let form = Form { in_drawer: self.is_from_drawer(), ..form.clone() };
        Ok(Some(self.draw_form(list, &*record, &form).await?.and(told)))
    }

    /// Whether the call is of a button inside the form of a record.
    fn is_of_the_form(&self) -> bool {
        self.ex.rq.parameter("_sourceKind") == Some("action") && self.ex.rq.parameter("_sourceId").is_some_and(|id| id.starts_with(NESTED_ACTION))
    }

    /// The rows another server has, or a button that calls it: the server makes the call.
    async fn asked_elsewhere(&self, list: &dyn Model, state: &Json) -> Result<Increment, ActionError> {
        let id = self.ex.rq.parameter("_sourceId").unwrap_or_default();
        if self.ex.rq.parameter("_sourceKind") == Some("rows") {
            let rows = self.meta.rest_listing.as_ref().ok_or_else(|| Forbidden(format!("{} has its own rows", self.meta.name)))?;
            let mut asked = state.clone();
            let of_the_list = |name: &String| self.params.contains_key(name) || self.scope.contains_key(name);
            asked.extend(self.ex.rq.parameters.iter().filter(|(k, _)| !k.starts_with('_') && !of_the_list(k)).map(|(k, v)| (k.clone(), v.clone())));
            return of_a_list(self.ex, rows.call().wire("GET"), false, asked, self.params.clone(), None).await;
        }
        let named = id.strip_prefix(BULK).unwrap_or(id);
        let button = self.meta.actions.iter().find(|a| a.id == named).and_then(|a| Some((a, a.rest_action.as_ref()?)));
        let (action, call) = button.ok_or_else(|| Forbidden(format!("no such call on {}", self.meta.name)))?;
        let stored = self.stored_selection(list, state).await?;
        self.ex.ensure_button_of_list(&self.drawing(), list, action, &stored)?;
        of_a_list(self.ex, call.call().wire("POST"), call.for_each_selected_row, stored, self.params.clone(), Some((self.meta, action))).await
    }

    async fn page(&self, list: &dyn Model, abilities: Abilities, at: At) -> Result<Increment, ActionError> {
        let refused = || Forbidden(format!("{} does not open that page", self.meta.name));
        let At::Record(mut form) = at else {
            return Ok(self.shown(&self.drawing().title_of(list), self.draw(list), None, None));
        };
        let Some(id) = form.id.clone() else {
            if abilities.create != Offer::On {
                return Err(refused().into());
            }
            return self.draw_form(list, &*self.blank(list).await?, &form).await;
        };
        let in_place = self.meta.record_page.as_ref().is_some_and(|p| p.edit_in_place) && abilities.edit && !self.edits_in_drawer();
        if form.mode == RecordMode::View && (in_place || !abilities.view) {
            form = Form { mode: RecordMode::Edit, in_place, ..form };
        }
        if form.mode == RecordMode::Edit && !abilities.edit || !abilities.any() {
            return Err(refused().into());
        }
        match self.find(list, &id, form.mode == RecordMode::Edit).await? {
            Some(record) => self.draw_form(list, &*record, &form).await,
            None => Ok(self.not_found(&id)),
        }
    }

    async fn delete(&self, list: &dyn Model, at: At, state: &Json) -> Result<Increment, ActionError> {
        let facets = list.facets();
        let of_its_page = match at {
            At::Record(form) => form.id,
            At::List => None,
        };
        let ids: Vec<String> = match &of_its_page {
            Some(id) => vec![id.clone()],
            None => selected(state)?.into_iter().map(|(id, _)| id).collect(),
        };
        // All of them or none.
        for id in &ids {
            self.ensure_reachable(list, id, false).await?;
        }
        self.ex.about_to_run(Some(self.meta), &["delete"]).await?;
        match (facets.crud, facets.deletable) {
            (Some(crud), _) => {
                for id in &ids {
                    crud.delete(id).await?;
                }
            }
            (None, Some(delete)) => delete.delete_all(&ids).await?,
            (None, None) => {}
        }
        let deleted = self.done("Deleted");
        Ok(if of_its_page.is_some() { self.go(&self.base) } else { self.search(list, state).await? }.and(deleted))
    }

    /// The list's own buttons, and what the form of a record does besides being saved.
    async fn other(&self, list: &mut dyn Model, abilities: Abilities, at: At, state: &Json) -> Result<Increment, ActionError> {
        let id = self.ex.rq.action_id.as_str();
        let refused = || Forbidden(format!("no such action '{}' on {}", id.chars().take(120).collect::<String>(), self.meta.name));
        let named = id.strip_prefix(BULK).unwrap_or(id);
        if let Some(action) = self.meta.actions.iter().find(|a| a.list_toolbar_button.is_some() && a.id == named) {
            return self.on_rows(list, action, state).await;
        }
        if let Some(action) = id.strip_prefix(BULK).and_then(|id| self.meta.actions.iter().find(|a| a.group_action.is_some() && a.id == id)) {
            let group = self.ex.rq.parameters.get("_groupValue").map(text_of).unwrap_or_default();
            if list.hooks().hides_on_group(action.id, &group) {
                return Err(Forbidden(format!("'{}' is not for that group of {}", action.id, self.meta.name)).into());
            }
            return self.on_rows(list, action, state).await;
        }
        if let Some(named) = id.strip_prefix(ON_RECORD) {
            let action = self.meta.actions.iter().find(|a| a.view_toolbar_button.is_some() && a.id == named).ok_or_else(refused)?;
            return self.on_record(list, abilities, action, at, state).await;
        }
        if id.starts_with("search-") || id.contains("fieldaction-") || id.starts_with(NESTED_ACTION) || rows::changes_rows(id) {
            let (id, is_new) = self.which(&at);
            self.ensure_page_reachable(list, id.as_deref(), is_new).await?;
            // A page to see the record that is not the form to change it has buttons of its own.
            let facets = list.facets();
            let page = facets.navigable.map(|n| n.record()).filter(|_| facets.crud.is_none());
            let has_a_page_to_see =
                page.zip(facets.editable).is_some_and(|(page, e)| !page.is(e.record())) && matches!(&at, At::Record(f) if f.mode == RecordMode::View);
            let form = match at {
                At::List if abilities.edit && id.is_some() => Form::of(RecordMode::Edit, id.as_deref().unwrap_or_default()),
                At::Record(form) if form.id.is_some() && abilities.edit && !has_a_page_to_see => Form { mode: RecordMode::Edit, ..form },
                At::Record(form) if form.id.is_some() && abilities.view => form,
                _ if abilities.create == Offer::On => Form::new(),
                _ => return Err(refused().into()),
            };
            let form = Form { in_drawer: self.is_from_drawer(), ..form };
            let (mut record, unread) = self.on_screen(list, &form, state).await?;
            let mut drawing = self.drawing_of(&form);
            return Ok(match self.ex.act(&mut drawing, &mut *record, state, &unread).await? {
                Outcome::Answer(answer) => answer,
                Outcome::Effect(effect) => {
                    let (rest, refresh) = without_refresh(effect);
                    let told = self.ex.answer(&drawing, &*record, rest);
                    if refresh { self.draw_form(list, &*record, &Form { touched: true, ..form }).await?.and(told) } else { told }
                }
            });
        }
        if abilities.any()
            && let Some(answer) = self.own(list, id, state).await?
        {
            return Ok(answer);
        }
        let mut drawing = self.drawing();
        Ok(match self.ex.act(&mut drawing, list, state, &[]).await? {
            Outcome::Answer(answer) => answer,
            Outcome::Effect(effect) => {
                let (rest, refresh) = without_refresh(effect);
                let told = self.ex.answer(&drawing, list, rest);
                if refresh { self.search(list, state).await?.and(told) } else { told }
            }
        })
    }

    /// A `#[toolbar]` method (or one a supplied button names) or an `#[action]` of a listing with records. A toolbar one
    /// that answers nothing searches again; an action's tells the list to; the search it asks for is the list's.
    async fn own(&self, list: &mut dyn Model, id: &str, state: &Json) -> Result<Option<Increment>, ActionError> {
        let find = |name: &str| self.meta.actions.iter().find(|a| a.id == name && a.list_toolbar_button.is_none() && a.group_action.is_none());
        let on_row = id.strip_prefix(BULK);
        let named = on_row.unwrap_or(id);
        let supplied = |hooks: &dyn crate::Page| {
            hooks
                .toolbar()
                .is_some_and(|buttons| buttons.iter().any(|b| self.drawing().supplied_button(b).get("actionId").and_then(Value::as_str) == Some(named)))
        };
        let Some(action) = find(named) else { return Ok(None) };
        let toolbar = on_row.is_some() && (action.toolbar.is_some() || supplied(list.hooks()));
        if !toolbar && (on_row.is_some() || action.action.is_none() || action.toolbar.is_some()) {
            return Ok(None);
        }
        let drawing = self.drawing();
        let effect = self.ex.run_of_list(&drawing, list, action, state, None).await?;
        let nothing = matches!(effect, Effect::None);
        let (rest, refresh) = without_refresh(searching_the_list(effect));
        let told = self.ex.answer(&drawing, list, rest);
        if nothing && !toolbar {
            let changed = UiCommand::dispatch_event(LISTING_CHANGED, Value::Null).wire(&self.ex.rq.initiator);
            return Ok(Some(Increment::command(changed)));
        }
        Ok(Some(if nothing || refresh { self.search(list, state).await?.and(told) } else { told }))
    }

    /// A button of the list, over the rows selected in it.
    async fn on_rows(&self, list: &mut dyn Model, action: &'static crate::meta::ActionMeta, state: &Json) -> Result<Increment, ActionError> {
        let stored = self.stored_selection(list, state).await?;
        let effect = self.ex.run_of_list(&self.drawing(), list, action, &stored, None).await?;
        // A button that says nothing, or only a message, changed the rows all the same.
        let quiet = is_quiet(&effect);
        let (rest, refresh) = without_refresh(searching_the_list(effect));
        let told = self.ex.answer(&self.drawing(), list, rest);
        Ok(if quiet || refresh { self.search(list, state).await?.and(told) } else { told })
    }

    async fn on_record(
        &self,
        list: &mut dyn Model,
        abilities: Abilities,
        action: &'static crate::meta::ActionMeta,
        at: At,
        state: &Json,
    ) -> Result<Increment, ActionError> {
        let in_place = self.meta.record_page.as_ref().is_some_and(|p| p.edit_in_place) && abilities.edit && !self.edits_in_drawer();
        let id = match at {
            At::Record(form) => form.id,
            At::List => id_in(state),
        };
        self.ensure_page_reachable(list, id.as_deref(), false).await?;
        let mode = if in_place { RecordMode::Edit } else { RecordMode::View };
        let form = Form { mode, id: id.clone(), in_place, touched: false, in_drawer: false };
        let mut record = None;
        if let Some(id) = &id
            && self.find(list, id, in_place).await?.is_some()
        {
            record = Some(self.on_screen(list, &form, state).await?.0);
        }
        let record: Option<Arc<dyn Model>> = record.map(Arc::from);
        let drawing = self.drawing_of(&form);
        let held = record.as_ref().map(|r| drawing.state_of(&**r)).unwrap_or_default();
        let effect = self.ex.run_of_list(&drawing, list, action, &held, record.clone().map(Record)).await?;
        let (rest, refresh) = without_refresh(effect);
        // What the button shows is about the record it was pressed on.
        let told = match &record {
            Some(record) => self.ex.answer(&drawing, &**record, rest),
            None => self.ex.answer(&drawing, list, rest),
        };
        if !refresh {
            return Ok(told);
        }
        // What the button changed is in the store by now.
        let again = match &id {
            Some(id) => self.find(list, id, in_place).await?,
            None => None,
        };
        let drawn = match again {
            Some(record) => self.draw_form(list, &*record, &form).await?,
            None => self.go(&self.base),
        };
        Ok(drawn.and(told))
    }

    /// The state with the selected rows as the store has them: the browser only says which they are. A listing with
    /// no records to open has nobody to ask, and keeps the posted ones.
    async fn stored_selection(&self, list: &dyn Model, state: &Json) -> Result<Json, ActionError> {
        let rows = selected(state)?;
        let mut out = state.clone();
        let facets = list.facets();
        if facets.crud.is_none() || rows.is_empty() {
            return Ok(out);
        }
        let drawing = self.drawing();
        let mut stored = vec![];
        for (id, posted) in rows {
            if let Some(record) = self.find(list, &id, false).await? {
                let mut row = wire_row(&drawing, list, &*record);
                // The values, not their look: they are read back into a record.
                row.extend(drawing.state_of(&*record));
                row.extend(posted.into_iter().filter(|(k, _)| k.starts_with('_')));
                stored.push(Value::from(row));
            }
        }
        out.insert(SELECTED.into(), stored.into());
        Ok(out)
    }
}

/// The selected rows by their id, each once.
fn selected(state: &Json) -> Result<Vec<(String, Json)>, ActionError> {
    let mut out: Vec<(String, Json)> = vec![];
    let mut seen = std::collections::HashSet::new();
    for row in state.get(SELECTED).and_then(Value::as_array).into_iter().flatten().filter_map(Value::as_object) {
        let Some(id) = row.get("id").map(text_of).filter(|id| !id.is_empty()) else { continue };
        if seen.insert(id.clone()) {
            out.push((id, obj(row.clone().into())));
        }
    }
    if out.len() > MAX_SELECTED {
        return Err(UserError::new(format!("Too many rows selected: at most {MAX_SELECTED} at a time.")).into());
    }
    Ok(out)
}

/// `run_action("search")` answered by one of its actions means the listing's search: run by the component that sent the
/// action, which is the page around the listing, the rows stayed as they were.
fn searching_the_list(effect: Effect) -> Effect {
    match effect {
        Effect::Command(command) if command.is_search() => Effect::Command(UiCommand::dispatch_event(LISTING_CHANGED, Value::Null)),
        Effect::Many(all) => Effect::Many(all.into_iter().map(searching_the_list).collect()),
        other => other,
    }
}

fn is_quiet(effect: &Effect) -> bool {
    match effect {
        Effect::None | Effect::Message(_) => true,
        Effect::Many(all) => all.iter().all(is_quiet),
        _ => false,
    }
}

/// What to answer besides drawing again, and whether to.
fn without_refresh(effect: Effect) -> (Effect, bool) {
    match effect {
        Effect::Refresh => (Effect::None, true),
        Effect::Many(all) => {
            let (rest, again): (Vec<_>, Vec<_>) = all.into_iter().map(without_refresh).unzip();
            (Effect::Many(rest), again.into_iter().any(|a| a))
        }
        effect => (effect, false),
    }
}
