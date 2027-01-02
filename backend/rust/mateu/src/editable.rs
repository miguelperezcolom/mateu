//! A record to be read, with an Edit button that turns it into its form.
//!
//! ```
//! # use mateu::prelude::*;
//! #[model(title = "Profile")]
//! #[derive(Default, Clone)]
//! struct Profile {
//!     #[field(required)]
//!     name: String,
//! }
//!
//! #[ui("/profile")]
//! #[derive(Default)]
//! struct ProfilePage;
//!
//! impl EditableView for ProfilePage {
//!     type Record = Profile;
//!     async fn load(&self, _: &RequestContext) -> Result<Profile, ActionError> {
//!         Ok(Profile { name: "Ada".into() })
//!     }
//!     async fn save(&self, _profile: Profile, _: &RequestContext) -> Result<(), ActionError> {
//!         Ok(())
//!     }
//! }
//! ```

use crate::component::Json;
use crate::core::build::{Node, new_id, obj, on};
use crate::core::drawing::{Drawing, RecordMode};
use crate::core::increment::Increment;
use crate::core::request::{Answer, Exchange};
use crate::core::state::SEAL;
use crate::core::sync::{Made, Outcome, assign};
use crate::core::validation::{TITLE, described};
use crate::core::{access, registry::normalize_route};
use crate::definitions::{REST_FETCH, button_of_a_record, options_of_a_record};
use crate::effect::{ActionError, Forbidden, UserError};
use crate::meta::TypeMeta;
use crate::{Model, RequestContext};
use serde_json::{Value, json};
use std::any::Any;
use std::pin::Pin;

/// It answers at its route, at `/view` below it and, to edit, at `/edit`.
pub trait EditableView: Send + Sync + 'static {
    type Record: Model;
    fn load(&self, request: &RequestContext) -> impl Future<Output = Result<Self::Record, ActionError>> + Send;
    /// The record as `load` answered it, with the fields the user may change as they left them.
    fn save(&self, record: Self::Record, request: &RequestContext) -> impl Future<Output = Result<(), ActionError>> + Send;
    fn read_only(&self) -> bool {
        false
    }
}

type Pending<'a, T> = Pin<Box<dyn Future<Output = Result<T, ActionError>> + Send + 'a>>;

/// An `EditableView` whatever its record: what the core works on.
pub trait AnyEditableView: Send + Sync {
    fn load<'a>(&'a self, request: &'a RequestContext) -> Pending<'a, Box<dyn Model>>;
    fn save<'a>(&'a self, record: Box<dyn Model>, request: &'a RequestContext) -> Pending<'a, ()>;
    fn read_only(&self) -> bool;
    fn record(&self) -> &'static TypeMeta;
}

impl<T: EditableView> AnyEditableView for T {
    fn load<'a>(&'a self, request: &'a RequestContext) -> Pending<'a, Box<dyn Model>> {
        Box::pin(async { Ok(Box::new(EditableView::load(self, request).await?) as Box<dyn Model>) })
    }
    fn save<'a>(&'a self, record: Box<dyn Model>, request: &'a RequestContext) -> Pending<'a, ()> {
        Box::pin(async {
            let record: Box<dyn Any> = record;
            // It is the one `load` made: of any other type there is nothing to save.
            let Ok(record) = record.downcast::<T::Record>() else { return Ok(()) };
            EditableView::save(self, *record, request).await
        })
    }
    fn read_only(&self) -> bool {
        EditableView::read_only(self)
    }
    fn record(&self) -> &'static TypeMeta {
        T::Record::describe()
    }
}

/// Asked before the route is looked for: `/profile/edit` is no page's, and it is this one's.
pub(crate) async fn before(exchange: Exchange<'_>) -> Answer {
    let (rq, registry) = (exchange.rq, exchange.mateu.registry());
    let found = registry.resolve_by_prefix(&rq.route);
    let named = rq.server_side_type.as_deref().and_then(|t| registry.by_name(t));
    let Some(meta) = named.or(found.as_ref().map(|(page, _)| *page)) else { return Ok(None) };
    let mut view = (meta.create)();
    if view.facets().editable_view.is_none() {
        return Ok(None);
    }
    access::ensure_may_open(exchange.who(), meta)?;
    let base = found.filter(|(page, _)| page.is(meta)).map_or_else(|| normalize_route(meta.route.as_deref().unwrap_or_default()).to_string(), |(_, base)| base);
    let mut drawing = exchange.drawing();
    exchange.locate(&mut drawing, meta, &base);
    assign(&mut *view, &drawing.defaults);
    let who = exchange.who();
    let mut said = crate::definitions::query_of(&exchange.rq.route);
    said.retain(|name, _| meta.field(name).is_some_and(|f| access::may_read(who, f) && access::left_open(who, meta, f)));
    let lost = assign(&mut *view, &said);
    exchange.could_not_read(meta, "the query", &lost);
    assign(&mut *view, &drawing.scope);
    view.open(exchange.request);
    let Some(editable) = view.facets().editable_view else { return Ok(None) };
    let record = editable.load(exchange.request).await?;
    access::ensure_may_open(exchange.who(), record.meta())?;
    let page = Page { exchange, drawing, owner: meta, base: format!("/{base}"), read_only: editable.read_only() || meta.read_only };
    page.answer(editable, record).await.map(Some)
}

struct Page<'a> {
    exchange: Exchange<'a>,
    /// Where the page is: what its route says.
    drawing: Drawing<'a>,
    owner: &'static TypeMeta,
    base: String,
    read_only: bool,
}

impl Page<'_> {
    async fn answer(&self, view: &dyn AnyEditableView, record: Box<dyn Model>) -> Result<Increment, ActionError> {
        let rq = self.exchange.rq;
        let edit = format!("{}/edit", self.base);
        let under = rq.path().strip_prefix(self.base.trim_start_matches('/')).unwrap_or_default();
        match rq.action_id.as_str() {
            "" if under.ends_with("/edit") => {
                self.ensure_editable()?;
                self.page(&*record, true, false).await
            }
            "" => self.page(&*record, false, false).await,
            "edit" => {
                self.ensure_editable()?;
                Ok(self.moved(self.page(&*record, true, false).await?, &edit, false))
            }
            "cancel-edit" => Ok(self.moved(self.page(&*record, false, false).await?, &format!("{}/view", self.base), true)),
            "save" => {
                self.ensure_editable()?;
                // Who asks may save it: a repeat has the first answer, whatever the record is like now.
                self.exchange.about_to_run(Some(self.owner), &["save"]).await?;
                let drawing = self.drawing(true);
                let made = self.filled(record, &drawing)?;
                let broken = drawing.violations(&*made.page, &made.unread);
                if !broken.is_empty() {
                    return Err(UserError::titled(TITLE, described(&broken)).into());
                }
                view.save(made.page, self.exchange.request).await?;
                let saved = view.load(self.exchange.request).await?;
                let mut out = self.moved(self.page(&*saved, false, false).await?, &format!("{}/view", self.base), true);
                out.messages.push(json!({"variant": "success", "position": "middle", "title": "", "text": drawing.t("Saved successfully"), "duration": 3000}));
                Ok(out)
            }
            REST_FETCH => {
                let drawing = self.drawing(!self.read_only && under.ends_with("/edit"));
                let made = self.filled(record, &drawing)?;
                let said = &self.drawing.scope;
                let on_screen = (&drawing, &*made.page);
                if rq.parameter("_sourceKind") == Some("action") {
                    return button_of_a_record(self.exchange, on_screen, said, said.clone()).await;
                }
                options_of_a_record(self.exchange, made.page.meta(), Some(on_screen), said, said.clone()).await
            }
            // The record's own: the search of a lookup, the button of a field, a row of a list.
            _ => {
                let editing = !self.read_only && under.ends_with("/edit");
                let mut drawing = self.drawing(editing);
                let mut made = self.filled(record, &drawing)?;
                Ok(match self.exchange.run(&mut drawing, &mut made).await? {
                    Outcome::Answer(answer) => answer,
                    Outcome::Effect(effect) => {
                        let (again, rest) = effect.without_refresh();
                        let drawn = if again { self.page(&*made.page, editing, true).await? } else { Increment::default() };
                        drawn.and(self.exchange.answer(&drawing, &*made.page, rest))
                    }
                })
            }
        }
    }

    fn ensure_editable(&self) -> Result<(), Forbidden> {
        if self.read_only { Err(Forbidden(format!("edit: {} is read-only", self.owner.name))) } else { Ok(()) }
    }

    fn drawing(&self, editing: bool) -> Drawing<'_> {
        let mut out = self.drawing.clone();
        out.mode = Some(if editing { RecordMode::Edit } else { RecordMode::View });
        out
    }

    /// What the browser posted over the record as it is now: what the caller cannot change needs no seal here.
    fn filled(&self, mut record: Box<dyn Model>, drawing: &Drawing) -> Result<Made, ActionError> {
        let mut state: Json = self.exchange.rq.component_state.clone();
        state.remove(SEAL);
        for field in record.meta().fields.iter().filter(|f| !drawing.visible(f) && !f.state_only) {
            let under = format!("{}-", field.id);
            state.retain(|k, _| k != field.id && !k.starts_with(&under));
        }
        let unread = drawing.bind_record(&mut *record, &state, false)?;
        record.open(self.exchange.request);
        Ok(Made { page: record, state, unread })
    }

    /// `touched`: it has what the browser posted.
    async fn page(&self, record: &dyn Model, editing: bool, touched: bool) -> Result<Increment, ActionError> {
        let mut drawing = self.drawing(editing);
        drawing.touched = touched;
        self.exchange.with_lists(&mut drawing, record).await?;
        let meta = record.meta();
        drawing.owners = vec![self.owner, meta];
        let button =
            |label: &str, id: &str, style: Option<&str>| obj(json!({"type": "Button", "label": drawing.t(label), "actionId": id, "buttonStyle": style}));
        let toolbar = match (editing, self.read_only) {
            (true, _) => vec![button("Cancel", "cancel-edit", Some("tertiary")), button("Save", "save", Some("primary"))],
            (false, false) => vec![button("Edit", "edit", None)],
            (false, true) => vec![],
        };
        let mut actions = drawing.inner_actions(record);
        let own = if self.read_only { &["cancel-edit"][..] } else { &["edit", "save", "cancel-edit"] };
        actions.extend(own.iter().map(|id| obj(json!({"id": id, "validationRequired": *id == "save"}))));
        if drawing.asks_the_server(record) {
            actions.push(obj(json!({"id": REST_FETCH, "validationRequired": false})));
        }
        let title = drawing.title_of(record);
        let head = Node::new("Page", json!({"title": title, "toolbar": toolbar, "toc": on(meta.toc || self.owner.toc)}));
        let component = obj(json!({
            "type": "ServerSide", "id": new_id(), "serverSideType": self.owner.name,
            "route": format!("{}{}", self.base, if editing { "/edit" } else { "" }),
            "children": [head.children(drawing.form_cards(record, !editing)).done()], "style": "width: 100%;",
            "initialData": drawing.state_of(record), "actions": actions, "triggers": [], "rules": drawing.rules(record),
            "pageWidth": meta.page_width.as_ref().or(self.owner.page_width.as_ref()), "pageType": if editing { "form" } else { "detail" },
            "confirmOnNavigationIfDirty": on(editing || meta.confirm_on_navigation_if_dirty), "validations": drawing.client_validations(record),
        }));
        Ok(drawing.fragment(record, Value::from(component), self.exchange.rq))
    }

    /// The page, and the address that goes with it.
    fn moved(&self, mut page: Increment, route: &str, clean: bool) -> Increment {
        let target = &self.exchange.rq.initiator;
        if clean {
            page.commands.push(json!({"targetComponentId": target, "type": "MarkAsClean"}));
        }
        page.commands.push(json!({"targetComponentId": target, "type": "PushStateToHistory", "data": route}));
        page
    }
}
