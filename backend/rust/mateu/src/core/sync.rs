//! A request over a page: it is made, filled, and drawn or one of its actions run.

use super::access;
use super::build::obj;
use super::drawing::Drawing;
use super::expression::Expression;
use super::fields::NESTED_ACTION;
use super::header::{enablement, triggered};
use super::increment::{Increment, Streamed};
use super::naming::action_id;
use super::request::{Exchange, Rq};
use super::rows;
use super::state::{Unread, nested_state};
use super::validation;
use super::way::text_of;
use crate::Model;
use crate::component::{Json, Prop};
use crate::core::view::has_row_buttons;
use crate::definitions::query_of;
use crate::effect::{ActionError, Call, Effect, Event, Forbidden, Frame, Record, UserError};
use crate::meta::{ActionMeta, FieldMeta, RestAction, TypeMeta};
use serde_json::{Value, json};

const NOT_AVAILABLE: &str = "This action is not available.";
const NO_LONGER_POSSIBLE: &str = "This is no longer possible. Reload the page and try again.";
const ON_ROW: &str = "action-on-row-";
const ISLANDS: &str = "_islands";

fn no_such(action: &str, page: &TypeMeta) -> ActionError {
    Forbidden(format!("no such action '{}' on {}", action.chars().take(120).collect::<String>(), page.name)).into()
}

/// A page as a request finds it, before it is drawn or one of its actions run.
pub struct Made {
    pub page: Box<dyn Model>,
    pub state: Json,
    pub unread: Vec<Unread>,
}

/// What running an action comes to: an answer already, or an effect that the page's family may draw in its own way.
pub enum Outcome {
    Answer(Increment),
    Effect(Effect),
}

/// What an action found: the page it is of, and the part of the page that has it.
struct Target<'t> {
    page: &'static TypeMeta,
    action: &'t ActionMeta,
    /// The nested forms down to it, and the same as the start of its keys: `supplier-`.
    path: Vec<String>,
    prefix: String,
}

/// `new State(page)`: the state a drawing of the page would bring, and nothing else.
fn state_only(drawing: &Drawing, page: &dyn Model, rq: &Rq) -> Increment {
    let drawn = drawing.page_answer(page, rq);
    let state = drawn.fragments.iter().find_map(|f| f.get("state").filter(|s| !s.is_null()).cloned()).unwrap_or_else(|| json!({}));
    Increment::fragment(json!({"targetComponentId": rq.initiator, "state": state, "action": "ReplaceKeepData"}))
}

impl<'a> Exchange<'a> {
    pub fn drawing(&self) -> Drawing<'a> {
        Drawing { kept: self.kept, ..Drawing::new(self.mateu, self.request, &self.rq.route) }
    }

    /// The answer of an ordinary page.
    pub async fn page(&self, page: &'static TypeMeta) -> Result<Increment, ActionError> {
        self.page_in(page, self.drawing()).await
    }

    async fn page_in(&self, meta: &'static TypeMeta, mut drawing: Drawing<'_>) -> Result<Increment, ActionError> {
        let mut made = self.made(meta, &mut drawing)?;
        if self.rq.is_load() {
            self.with_lists(&mut drawing, &*made.page).await?;
            return Ok(drawing.page_answer(&*made.page, self.rq));
        }
        Ok(match self.run(&mut drawing, &mut made).await? {
            Outcome::Answer(answer) => answer,
            Outcome::Effect(effect) => {
                self.with_lists(&mut drawing, &*made.page).await?;
                self.answer(&drawing, &*made.page, effect)
            }
        })
    }

    pub fn made(&self, meta: &'static TypeMeta, drawing: &mut Drawing<'_>) -> Result<Made, ActionError> {
        access::ensure_may_open(self.who(), meta)?;
        let state = with_islands(&self.rq.component_state, meta);
        let mut page = (meta.create)();
        self.locate(drawing, meta, &self.rq.route);
        assign(&mut *page, &drawing.defaults);
        let state = self.with_query(state, meta);
        let unread = drawing.bind(&mut *page, &state);
        let shown = self.is_shown_only(drawing, &mut *page);
        let given = drawing.scope.iter().filter(|(name, _)| self.rq.is_load() || !shown.contains(name));
        let lost = assign(&mut *page, &given.map(|(k, v)| (k.clone(), v.clone())).collect());
        self.could_not_read(meta, "the address", &lost);
        self.could_not_read(meta, "the request", &unread.iter().map(|u| u.key.clone()).filter(|k| self.is_of_the_query(k)).collect::<Vec<_>>());
        page.open(self.request);
        Ok(Made { page, state, unread })
    }

    /// What the query of the address says of a page's fields, where the browser says nothing of them: as in Java.
    fn with_query(&self, mut state: Json, page: &TypeMeta) -> Json {
        for (name, value) in query_of(&self.rq.route) {
            let plain = page.field(&name).is_some_and(|f| f.nested().is_none() && f.row().is_none() && !f.has_no_value());
            let unsaid = state.get(&name).is_none_or(|v| v.is_null() && self.rq.is_load());
            if plain && unsaid {
                state.insert(name, value);
            }
        }
        state
    }

    fn is_of_the_query(&self, name: &str) -> bool {
        query_of(&self.rq.route).contains_key(name)
    }

    /// A value that is not one of its field's is said, not just left out.
    pub fn could_not_read(&self, page: &TypeMeta, from: &str, fields: &[String]) {
        for name in fields {
            self.mateu.log(&format!("{}.{name}: {from} gives it a value it cannot take, and it keeps the one it had", page.name));
        }
    }

    /// The fields the address gives a value and the caller may not change. Anybody writes an address, so an action does
    /// not take it. But what a list of the page is about does come from it, while the page says nothing of its own.
    fn is_shown_only(&self, drawing: &mut Drawing<'_>, page: &mut dyn Model) -> Vec<String> {
        let (meta, who) = (page.meta(), self.who());
        let fresh = (meta.create)();
        let mut shown = vec![];
        for field in meta.fields.iter().filter(|f| !access::left_open(who, meta, f) && !drawing.fixed.iter().any(|name| name == f.id)) {
            let Some(given) = drawing.scope.get(field.id) else { continue };
            let own = fresh.field(field.id).map(|v| v.to_wire()).unwrap_or_default();
            if meta.fields.iter().any(|list| list.is_about(field.id)) {
                if !(validation::is_blank(&own) || !field.nullable && own == json!(0)) {
                    drawing.scope.remove(field.id);
                }
                continue;
            }
            // The page was drawn with it: it is in its seal.
            if let Some(slot) = page.field_mut(field.id)
                && text_of(&slot.to_wire()) == text_of(given)
            {
                slot.assign(&own);
            }
            shown.push(field.id.to_string());
        }
        shown
    }

    /// `hotels/:id`: the page's `id` is the route's, whatever the browser says.
    pub fn locate(&self, drawing: &mut Drawing<'_>, page: &TypeMeta, route: &str) {
        if let Some(place) = self.place_of(page) {
            (drawing.scope, drawing.fixed, drawing.titles) = (place.parameters, place.fixed, place.titles);
            drawing.defaults = place.defaults;
        } else if let Some((at, parameters)) = self.mateu.registry().at(route)
            && at.is(page)
        {
            drawing.scope = parameters;
        }
    }

    /// The call the button the request names makes, for a caller who may press it now. `None`: it runs a method.
    pub fn call_of_a_button(&self, meta: &'static TypeMeta) -> Result<Option<(&'static TypeMeta, &'static ActionMeta, &'static RestAction)>, ActionError> {
        let mut drawing = self.drawing();
        let made = self.made(meta, &mut drawing)?;
        self.call_of_a_button_in(&drawing, &*made.page, &made.state)
    }

    /// The same for a page, or a record, that is made.
    pub fn call_of_a_button_in(
        &self,
        drawing: &Drawing<'_>,
        page: &dyn Model,
        state: &Json,
    ) -> Result<Option<(&'static TypeMeta, &'static ActionMeta, &'static RestAction)>, ActionError> {
        let meta = page.meta();
        let owner = |at: &'static TypeMeta, segment: &str| at.field(segment).and_then(FieldMeta::nested);
        let id = self.rq.action_id.strip_prefix(NESTED_ACTION).unwrap_or(&self.rq.action_id);
        let (of, name) = id.rsplit_once('-').map_or((Some(meta), id), |(path, name)| (path.split('-').try_fold(meta, owner), name));
        let found = of.and_then(|of| of.action(name).and_then(|a| Some((of, a, a.rest_action.as_ref()?))));
        let Some(found) = found else { return Ok(None) };
        let target = self.target(drawing, page)?;
        let part = part(page, &target.path).ok_or_else(|| no_such(&self.rq.action_id, meta))?;
        self.ensure_offered(drawing, page, part, &target, state)?;
        Ok(Some(found))
    }

    /// The same for a button of a list.
    pub fn ensure_button_of_list(&self, drawing: &Drawing<'_>, list: &dyn Model, action: &'static ActionMeta, stored: &Json) -> Result<(), ActionError> {
        let target = Target { page: list.meta(), action, path: vec![], prefix: String::new() };
        self.ensure_offered(drawing, list, list, &target, stored)
    }

    /// Runs what the request names of a page.
    pub async fn run(&self, drawing: &mut Drawing<'_>, made: &mut Made) -> Result<Outcome, ActionError> {
        self.act(drawing, &mut *made.page, &made.state, &made.unread).await
    }

    pub async fn act(&self, drawing: &mut Drawing<'_>, page: &mut dyn Model, state: &Json, unread: &[Unread]) -> Result<Outcome, ActionError> {
        let (rq, meta) = (self.rq, page.meta());
        let id = rq.action_id.as_str();
        if let Some(answer) = rows::row_action(drawing, meta, rq) {
            return Ok(Outcome::Answer(answer));
        }
        if let Some(field) = id.strip_prefix("search-") {
            return self.lookup(drawing, page, field).map(Outcome::Answer);
        }
        let target = self.target(drawing, page)?;
        let of = part(page, &target.path).ok_or_else(|| no_such(id, meta))?;
        self.ensure_offered(drawing, page, of, &target, state)?;
        let action = target.action;
        if (action.toolbar.is_some() || action.button.is_some()) && action.for_grid().is_none() {
            let broken = drawing.violations(page, unread);
            if !broken.is_empty() {
                return Err(UserError::titled(validation::TITLE, validation::described(&broken)).into());
            }
        }
        let call = self.call(&target, state);
        let is_field_action = id.contains("fieldaction-");
        let (owner, method, path, prefix) = (target.page, action.id, target.path.clone(), target.prefix.clone());
        drop(target);
        let acting = part_mut(page, &path).ok_or_else(|| no_such(id, meta))?;
        self.about_to_run(Some(owner), &[method, id]).await?;
        let effect = acting.run(method, &call).await.ok_or_else(|| no_such(id, meta))??;
        drawing.nested_path = prefix;
        Ok(Outcome::Effect(if is_field_action && matches!(effect, Effect::None) { Effect::Refresh } else { effect }))
    }

    /// Runs a button of a list. `stored` is the state with what the store says of the records it is about, which
    /// decides; what the browser says of them only chooses the text of the refusal.
    pub async fn run_of_list(
        &self,
        drawing: &Drawing<'_>,
        list: &mut dyn Model,
        action: &'static ActionMeta,
        stored: &Json,
        record: Option<Record>,
    ) -> Result<Effect, ActionError> {
        let target = Target { page: list.meta(), action, path: vec![], prefix: String::new() };
        if let Err(refused) = self.ensure_offered(drawing, list, list, &target, stored) {
            self.ensure_offered(drawing, list, list, &target, &self.rq.component_state)?;
            return Err(if refused.find::<Forbidden>().is_some() { refused } else { UserError::new(NO_LONGER_POSSIBLE).into() });
        }
        let mut call = self.call(&target, stored);
        call.record = record;
        self.about_to_run(Some(target.page), &[action.id]).await?;
        list.run(action.id, &call).await.ok_or_else(|| no_such(action.id, target.page))?
    }

    /// Whether a method that the page's family has found to be one of its own can run, with the checks of any other. From
    /// here on a repeat has the first answer.
    pub async fn ensure_own(&self, drawing: &Drawing<'_>, made: &Made, action: &'static ActionMeta) -> Result<(), ActionError> {
        let target = Target { page: made.page.meta(), action, path: vec![], prefix: String::new() };
        self.ensure_offered(drawing, &*made.page, &*made.page, &target, &made.state)?;
        self.about_to_run(Some(target.page), &[action.id]).await
    }

    /// Runs it, after `ensure_own`.
    pub async fn run_own(&self, made: &mut Made, action: &'static ActionMeta) -> Result<Effect, ActionError> {
        let meta = made.page.meta();
        let target = Target { page: meta, action, path: vec![], prefix: String::new() };
        let call = self.call(&target, &made.state);
        made.page.run(action.id, &call).await.ok_or_else(|| no_such(action.id, meta))?
    }

    /// The method the id names, among those the page has and shows to the caller.
    fn target<'t>(&self, drawing: &Drawing, page: &'t dyn Model) -> Result<Target<'t>, ActionError> {
        let id = self.rq.action_id.as_str();
        let refused = || no_such(id, page.meta());
        let mut owner: &'static TypeMeta = page.meta();
        let mut path = vec![];
        // A button of a row of one of the form's lists runs the form's method of its name.
        let named = id.strip_prefix(ON_ROW).filter(|_| has_row_buttons(owner)).map(action_id);
        let mut rest = named.as_deref().unwrap_or(id);
        if let Some(nested) = id.strip_prefix(NESTED_ACTION) {
            rest = nested;
            while owner.action(rest).is_none()
                && let Some((segment, after)) = rest.split_once('-')
                && let Some(field) = owner.field(segment)
            {
                let nested = field.nested().filter(|_| drawing.visible(field)).ok_or_else(refused)?;
                path.push(segment.to_string());
                (owner, rest) = (nested, after);
            }
            if path.is_empty() {
                return Err(refused());
            }
        }
        let prefix: String = path.iter().map(|p| format!("{p}-")).collect();
        let method = match rest.strip_prefix("fieldaction-") {
            Some(named) => {
                let buttons = owner.fields.iter().filter(|f| drawing.visible(f)).flat_map(|f| f.field_action.iter().map(move |a| (f, action_id(&a.method))));
                buttons.filter(|(f, method)| named == format!("{}-{method}", f.id)).map(|(_, method)| method).next().ok_or_else(refused)?
            }
            None => rest.to_string(),
        };
        let action = owner.action(&method).ok_or_else(refused)?;
        let declared = action.handler || action.action.is_some() || action.button.is_some() || action.toolbar.is_some() || action.fab.is_some();
        if !declared && !triggered(owner).contains(&method) {
            return Err(refused());
        }
        Ok(Target { page: owner, action, path, prefix })
    }

    /// `page`: what the request is for; `of`: it, or the form inside it whose action it is.
    fn ensure_offered(&self, drawing: &Drawing, page: &dyn Model, of: &dyn Model, target: &Target, state: &Json) -> Result<(), ActionError> {
        let id = target.action.id;
        access::ensure_may_run(self.who(), target.action)?;
        if of.hooks().is_hidden(id) {
            return Err(no_such(id, target.page));
        }
        if of.hooks().is_disabled(id) {
            return Err(UserError::new(NOT_AVAILABLE).into());
        }
        let mut when = enablement(target.action);
        if when.enabled_when.is_none()
            && let Some(tree) = of.hooks().component()
        {
            tree.walk(&mut |c| {
                let named = c.text("actionId").map(|a| self.mateu.action_named(a).unwrap_or_else(|| a.into()));
                if when.enabled_when.is_none() && c.wire_type() == "Button" && named.as_deref() == Some(id) {
                    when.enabled_when = c.text("enabledWhen").map(String::from);
                    when.disabled_reason = c.text("disabledReason").map(String::from);
                }
            });
        }
        if when.enabled_when.is_none()
            && let Some((condition, reason)) = self.kept.layout.as_ref().filter(|l| l.of.is(page.meta())).and_then(|l| l.enablement(&self.rq.action_id))
        {
            (when.enabled_when, when.disabled_reason) = (Some(condition), reason);
        }
        let Some(condition) = when.enabled_when.filter(|w| !w.trim().is_empty() && !is_of_the_browser(w)) else { return Ok(()) };
        // Outside the subset, only the browser decides.
        let Ok(condition_read) = Expression::parse(&condition) else { return Ok(()) };
        let nested = if target.path.is_empty() { state.clone() } else { nested_at(state, &target.path) };
        let selection = selection(state, &nested, target);
        let over = |held: &Json| obj(json!({"state": held, "appState": self.rq.app_state, "selection": selection, "selectionCount": selection.len()}));
        let checked = drawing.checked_state(page, state);
        let scope = over(&checked);
        let enabled = condition_read.holds(&scope).unwrap_or_else(|why| {
            self.mateu.log(&format!(
                "refused: '{id}' of {} is enabled when \"{condition}\", which cannot be evaluated over what the page holds ({why})",
                target.page.name
            ));
            false
        });
        if enabled {
            return Ok(());
        }
        // The record changed since the page was drawn.
        if drawing.record.is_some() && condition_read.holds(&over(state)).unwrap_or(false) {
            return Err(UserError::new(NO_LONGER_POSSIBLE).into());
        }
        let reason =
            when.disabled_reason.map(|r| filled(&r, &over(&access::readable(self.who(), page.meta(), checked.clone())))).filter(|r| !r.trim().is_empty());
        Err(UserError::new(reason.unwrap_or_else(|| NOT_AVAILABLE.into())).into())
    }

    fn call(&self, target: &Target, state: &Json) -> Call {
        let rq = self.rq;
        let text = |name: &str| rq.parameter(name).map(String::from);
        let nested = nested_at(state, &target.path);
        Call {
            action_id: rq.action_id.clone(),
            parameters: rq.parameters.clone(),
            component_state: access::readable(self.who(), target.page, nested.clone()),
            app_state: rq.app_state.clone(),
            identity: self.request.identity.clone(),
            event: Event {
                field_id: text("_fieldId"),
                value: rq.parameters.get("_value").cloned().unwrap_or_default(),
                language: text("_language"),
                trigger: rq.trigger.clone(),
                control_id: rq.control_id.clone(),
            },
            selected: selection(state, &nested, target),
            record: None,
        }
    }

    /// One answer of an action's stream, drawn.
    pub async fn frame(&self, frame: Frame) -> Result<Increment, ActionError> {
        let mut drawing = self.drawing();
        let (page, state) = match frame {
            Frame::View(page) => (page, false),
            Frame::State(page) => (page, true),
        };
        self.with_lists(&mut drawing, &*page).await?;
        Ok(if state { state_only(&drawing, &*page, self.rq) } else { drawing.page_answer(&*page, self.rq) })
    }

    /// What an action answered, for the browser.
    pub fn answer(&self, drawing: &Drawing, page: &dyn Model, effect: Effect) -> Increment {
        let rq = self.rq;
        match effect {
            Effect::None => Increment::default(),
            Effect::Refresh => drawing.page_answer(page, rq),
            Effect::State => state_only(drawing, page, rq),
            Effect::Stream(answers) => Increment { streams: vec![Streamed::new(rq.clone(), answers)], ..Increment::default() },
            Effect::Message(message) => {
                let mut wire = message.wire();
                for name in ["title", "text"] {
                    if let Some(Value::String(text)) = wire.get_mut(name) {
                        *text = self.mateu.told(text, self.request);
                    }
                }
                Increment::message(wire)
            }
            Effect::Command(command) => Increment::command(command.wire(&rq.initiator)),
            Effect::Document(document) => {
                let data = self.mateu.documents().handed(document, &self.request.base_url);
                Increment::command(json!({"targetComponentId": rq.initiator, "type": "DownloadFile", "data": data}))
            }
            Effect::Banners { banners, append } => Increment {
                banners: banners
                    .iter()
                    .map(|b| {
                        json!({
                            "theme": b.theme, "title": b.title, "description": b.description, "hasIcon": true,
                            "hasCloseButton": b.closeable.then_some(true), "timeoutSeconds": Some(b.timeout_seconds).filter(|s| *s > 0),
                        })
                    })
                    .collect(),
                append_banners: append,
                ..Increment::default()
            },
            Effect::Show(mut component) => {
                self.mateu.warn_of_unknown_actions(page.meta(), std::iter::once(&component));
                let drawing = &drawing.over(page);
                let is_panel = component.wire_type() == "ActionPanel";
                if is_panel {
                    component.put("inline", Prop::Json(false.into()));
                }
                let over = is_panel || matches!(component.wire_type(), "Drawer" | "Dialog" | "ConfirmDialog");
                let mut wire = drawing.map_component(&component);
                if is_panel {
                    over_the_page(&mut wire, rq);
                }
                Increment::fragment(json!({"targetComponentId": rq.initiator, "component": wire, "action": if over { "Add" } else { "Replace" }}))
            }
            Effect::Many(effects) => effects.into_iter().map(|e| self.answer(drawing, page, e)).fold(Increment::default(), Increment::and),
        }
    }

    /// `search-supplier`, or `search-lines-product` for a column: a page of the options that match. Of a form inside,
    /// `search-supplier-city`: that form's own `lookup` answers.
    fn lookup(&self, drawing: &Drawing, page: &dyn Model, named: &str) -> Result<Increment, ActionError> {
        let refused = || no_such(&self.rq.action_id, page.meta());
        let (mut meta, mut rest, mut path) = (page.meta(), named, vec![]);
        while let Some((segment, after)) = rest.split_once('-')
            && let Some(nested) = meta.field(segment).filter(|f| drawing.visible(f)).and_then(FieldMeta::nested)
        {
            path.push(segment.to_string());
            (meta, rest) = (nested, after);
        }
        let is_open = |f: &&FieldMeta| f.lookup && drawing.visible(f);
        let plain = meta.field(rest).filter(is_open);
        let column = || {
            let (list, column) = rest.rsplit_once('-')?;
            meta.field(list).filter(|f| drawing.visible(f))?.row()?.field(column).filter(is_open)
        };
        let field = plain.or_else(column).ok_or_else(refused)?;
        let number = |name: &str| self.rq.parameters.get(name).and_then(Value::as_u64).map(|n| n as usize);
        let (number, size) = (number("page").unwrap_or(0), number("size").filter(|s| *s > 0).unwrap_or(10).min(1000));
        let text = self.rq.parameter("searchText").unwrap_or_default().to_lowercase();
        let fresh = (meta.create)();
        let found = part(page, &path).unwrap_or(&*fresh).hooks().lookup(field.id, &text, number, size);
        let data = json!({named: {"searchSignature": text, "pageSize": size, "pageNumber": number, "totalElements": found.total, "content": found.options}});
        Ok(Increment::fragment(json!({"targetComponentId": self.rq.initiator, "data": data, "action": "Replace"})))
    }

    /// `_level/Hotel/conditions`: a nested form asked for on its own, by a tab that opens.
    pub async fn level(&self) -> Result<Option<Increment>, ActionError> {
        let parts: Vec<_> = self.rq.path().split('/').collect();
        let ["_level", host, key] = parts[..] else { return Ok(None) };
        let refused = || Forbidden(format!("no such level '{key}'"));
        let mut drawing = self.drawing();
        let mut owner = self.mateu.registry().by_name(host).ok_or_else(refused)?;
        self.ensure_open_page(owner)?;
        for segment in key.split('-') {
            let field = owner.field(segment).filter(|f| drawing.visible(f)).ok_or_else(refused)?;
            owner = field.nested().ok_or_else(refused)?;
        }
        if self.rq.server_side_type.as_deref().is_some_and(|t| t != owner.name) {
            return Err(refused().into());
        }
        drawing.island = true;
        self.page_in(owner, drawing).await.map(Some)
    }
}

/// Gives the fields of a page these values.
/// Writes values the server says, by field name. Answers the names of the ones their field could not take.
pub fn assign(page: &mut dyn Model, values: &Json) -> Vec<String> {
    values.iter().filter(|(name, value)| !restore(page, name, value, 0)).map(|(name, _)| name.clone()).collect()
}

/// One of them, a struct and a list of structs included, which `from_wire` does not make. `false`: the field has it
/// not, and keeps what it had.
fn restore(page: &mut dyn Model, name: &str, value: &Value, depth: usize) -> bool {
    let Some(meta) = page.meta().field(name) else { return true };
    let Some(field) = page.field_mut(name) else { return true };
    match value {
        Value::Object(inner) if meta.nested().is_some() && depth < MAX_NESTED_VALUES => {
            let Some(nested) = field.model_mut() else { return false };
            inner.iter().fold(true, |all, (name, value)| restore(nested, name, value, depth + 1) && all)
        }
        Value::Array(rows) if meta.row().is_some() && depth < MAX_NESTED_VALUES => {
            let mut all = true;
            field.set_rows(&vec![None; rows.len()], &mut |i, row| {
                for (name, value) in rows[i].as_object().into_iter().flatten() {
                    all = restore(row, name, value, depth + 1) && all;
                }
            });
            all
        }
        // A struct that is not there.
        Value::Null if meta.nested().is_some() => true,
        value => field.assign(value),
    }
}

const MAX_NESTED_VALUES: usize = 8;

fn part<'m>(page: &'m dyn Model, path: &[String]) -> Option<&'m dyn Model> {
    path.iter().try_fold(page, |at, field| at.field(field)?.model())
}

fn part_mut<'m>(page: &'m mut dyn Model, path: &[String]) -> Option<&'m mut dyn Model> {
    path.iter().try_fold(page, |at, field| at.field_mut(field)?.model_mut())
}

fn nested_at(state: &Json, path: &[String]) -> Json {
    path.iter().fold(state.clone(), |at, field| nested_state(&at, field).unwrap_or_default())
}

/// The rows selected in the list the action is for.
fn selection(state: &Json, nested: &Json, target: &Target) -> Vec<Value> {
    let rows =
        |state: &Json, key: &str| state.get(key).and_then(Value::as_array).map(|rows| rows.iter().filter(|r| r.is_object()).cloned().collect::<Vec<_>>());
    if let Some(grid) = target.action.for_grid() {
        let key = format!("{grid}_selected_items");
        return rows(state, &format!("{}{key}", target.prefix)).or_else(|| rows(nested, &key)).unwrap_or_default();
    }
    let mut keys: Vec<_> = state.keys().filter(|k| k.ends_with("_selected_items")).collect();
    keys.sort();
    rows(state, "crud_selected_items").or_else(|| keys.into_iter().find_map(|k| rows(state, k))).unwrap_or_default()
}

/// `data` and `appData` are only in the browser.
fn is_of_the_browser(condition: &str) -> bool {
    condition.split(|c: char| !(c.is_alphanumeric() || matches!(c, '_' | '$' | '.'))).any(|word| {
        let head = word.split('.').next().unwrap_or_default();
        head == "data" || head == "appData"
    })
}

/// `${state.name}` in a reason.
fn filled(text: &str, scope: &Json) -> String {
    let mut out = String::new();
    let mut rest = text;
    while let Some((before, after)) = rest.split_once("${") {
        let Some((expression, tail)) = after.split_once('}') else { break };
        out.push_str(before);
        out.push_str(&Expression::parse(expression).and_then(|e| e.text(scope)).unwrap_or_default());
        rest = tail;
    }
    out + rest
}

/// The state of the tabs that loaded on their own, where the page has it.
fn with_islands(state: &Json, page: &TypeMeta) -> Json {
    let mut out = state.clone();
    let Some(Value::Object(islands)) = out.remove(ISLANDS) else { return out };
    for (key, posted) in islands {
        let Value::Object(mut posted) = posted else { continue };
        let known = key.split('-').try_fold(page, |at, segment| at.field(segment)?.nested()).is_some();
        if known {
            let under = format!("{key}-");
            out.retain(|k, _| *k != key && !k.starts_with(&under));
            posted.retain(|k, _| !k.starts_with('_'));
            out.insert(key, posted.into());
        }
    }
    out
}

/// A panel of actions over the page: opened from a row, its actions are about that row.
fn over_the_page(panel: &mut Value, rq: &Rq) {
    let row = rq.action_id.strip_prefix(ON_ROW).and_then(|_| rq.parameters.get("_clickedRow"));
    let metadata = &mut panel["metadata"];
    metadata["overlay"] = true.into();
    let Some(row) = row else { return };
    for item in metadata["categories"].as_array_mut().into_iter().flatten().flat_map(|c| c["actions"].as_array_mut().into_iter().flatten()) {
        if let Some(id) = item["actionId"].as_str().filter(|id| !id.trim().is_empty() && !id.starts_with(ON_ROW)) {
            item["actionId"] = format!("{ON_ROW}{id}").into();
        }
        let mut parameters = item["parameters"].as_object().cloned().unwrap_or_default();
        parameters.insert("_clickedRow".into(), row.clone());
        item["parameters"] = parameters.into();
    }
}
