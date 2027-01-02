//! What an action receives and what it answers.

use crate::component::Component;
use crate::context::Identity;
use crate::document::Document;
use crate::{Model, wire};
use base64::Engine;
use serde_json::{Map, Value, json};
use std::collections::VecDeque;
use std::future::poll_fn;
use std::sync::{Arc, Mutex, PoisonError};
use std::task::Poll;

/// What the browser sent with an action.
#[derive(Debug, Clone, Default)]
pub struct Call {
    pub action_id: String,
    pub parameters: Map<String, Value>,
    /// The page's state as the browser holds it. The fields of `self` are already filled from it, minus what the
    /// caller may not write: prefer them.
    pub component_state: Map<String, Value>,
    pub app_state: Map<String, Value>,
    pub identity: Option<Identity>,
    pub event: Event,
    pub(crate) selected: Vec<Value>,
    pub(crate) record: Option<Record>,
}

impl Call {
    /// The rows selected in a list of the page (or of the nested form the action is of), as the browser sent them.
    pub fn selected_in<T: Model + Default>(&self, list: &str) -> Vec<T> {
        let rows = self.component_state.get(&format!("{list}_selected_items")).and_then(Value::as_array);
        rows.into_iter().flatten().filter_map(Value::as_object).map(row_of).collect()
    }
}

/// The record of a `#[view_toolbar_button]`, as the store has it.
#[doc(hidden)]
#[derive(Clone)]
pub struct Record(pub(crate) std::sync::Arc<dyn Model>);
impl std::fmt::Debug for Record {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        self.0.fmt(f)
    }
}

/// Where the action came from.
#[derive(Debug, Clone, Default)]
pub struct Event {
    pub field_id: Option<String>,
    pub value: Value,
    pub language: Option<String>,
    /// `click`, `shortcut`, `trigger`, `event`, `agent`, `system` or `unknown`.
    pub trigger: String,
    pub control_id: Option<String>,
}

/// An argument an action can ask for.
#[diagnostic::on_unimplemented(
    message = "an action cannot ask for a `{Self}`",
    note = "it can ask for: &Call, Event, Clicked<Row>, Selected<Row>, Opened<Row>, Parameters, Option<Identity>"
)]
pub trait FromCall<'a>: Sized {
    fn from_call(call: &'a Call) -> Result<Self, ActionError>;
}

impl<'a> FromCall<'a> for &'a Call {
    fn from_call(call: &'a Call) -> Result<Self, ActionError> {
        Ok(call)
    }
}
impl FromCall<'_> for Event {
    fn from_call(call: &Call) -> Result<Self, ActionError> {
        Ok(call.event.clone())
    }
}
impl FromCall<'_> for Option<Identity> {
    fn from_call(call: &Call) -> Result<Self, ActionError> {
        Ok(call.identity.clone())
    }
}

/// The parameters of the button that started the action.
pub struct Parameters(pub Map<String, Value>);
impl FromCall<'_> for Parameters {
    fn from_call(call: &Call) -> Result<Self, ActionError> {
        Ok(Self(call.parameters.clone()))
    }
}

/// The row the user clicked, as the browser sent it: look the record up again before trusting it.
pub struct Clicked<T>(pub T);
impl<T: Model + Default> FromCall<'_> for Clicked<T> {
    fn from_call(call: &Call) -> Result<Self, ActionError> {
        match call.parameters.get("_clickedRow") {
            Some(Value::Object(row)) => Ok(Self(row_of(row))),
            _ => Err(UserError::new("Click on a row first").into()),
        }
    }
}

/// The rows the user selected, as the browser sent them: look the records up again before trusting them.
pub struct Selected<T>(pub Vec<T>);
impl<T: Model + Default> FromCall<'_> for Selected<T> {
    fn from_call(call: &Call) -> Result<Self, ActionError> {
        Ok(Self(call.selected.iter().filter_map(Value::as_object).map(row_of).collect()))
    }
}

/// The record whose page has the button (`#[view_toolbar_button]` of a list), as the store has it.
#[derive(Debug)]
pub struct Opened<'a, T>(pub &'a T);
impl<T> std::ops::Deref for Opened<'_, T> {
    type Target = T;
    fn deref(&self) -> &T {
        self.0
    }
}
impl<'a, T: Model> FromCall<'a> for Opened<'a, T> {
    fn from_call(call: &'a Call) -> Result<Self, ActionError> {
        let record = call.record.as_ref().and_then(|r| r.0.as_any().downcast_ref());
        record.map(Self).ok_or_else(|| UserError::new(crate::listing::NO_LONGER_EXISTS).into())
    }
}

fn row_of<T: Model + Default>(row: &Map<String, Value>) -> T {
    let mut out = T::default();
    fill(&mut out, row, 0);
    out
}

fn fill(row: &mut dyn Model, values: &Map<String, Value>, depth: usize) {
    const DEEPEST: usize = 16;
    for (id, value) in values {
        let Some(field) = row.field_mut(id) else { continue };
        if field.assign(value) && !value.is_array() || depth > DEEPEST {
            continue;
        }
        match value {
            Value::Object(inner) => {
                if let Some(nested) = field.model_mut() {
                    fill(nested, inner, depth + 1);
                }
            }
            Value::Array(rows) if field.rows().is_some() => {
                let rows: Vec<_> = rows.iter().filter_map(Value::as_object).collect();
                field.set_rows(&vec![None; rows.len()], &mut |i, row| fill(row, rows[i], depth + 1));
            }
            _ => {}
        }
    }
}

/// What a store of yours answers: `Box::pin(async move { … })`.
pub type Pending<'a, T> = std::pin::Pin<Box<dyn Future<Output = Result<T, ActionError>> + Send + 'a>>;

/// What an action answers.
#[derive(Debug, Default)]
pub enum Effect {
    #[default]
    None,
    /// Draw the page again, with what the action left in it.
    Refresh,
    Message(Message),
    Command(UiCommand),
    /// A file, shown or saved.
    Document(Document),
    /// A drawer or a dialog opens over the page; any other component takes its place.
    Show(Component),
    Banners {
        banners: Vec<PageBanner>,
        append: bool,
    },
    Many(Vec<Effect>),
    /// Only the page's state travels, as the action left it: the page is not drawn again (Java's `new State(this)`).
    State,
    /// Answers that keep coming while the action works: see [`Effect::stream`].
    Stream(Answers),
}

impl Effect {
    /// Whether the page is to be drawn again, and the rest of what happens.
    pub(crate) fn without_refresh(self) -> (bool, Self) {
        match self {
            Self::Refresh => (true, Self::None),
            Self::Many(effects) => {
                let (again, rest): (Vec<_>, Vec<_>) = effects.into_iter().map(Self::without_refresh).unzip();
                (again.contains(&true), Self::Many(rest))
            }
            other => (false, other),
        }
    }
    /// Answers that keep coming, for an `#[action(sse)]` (Java's `Flux`). `work` runs after the action and says what the
    /// browser gets and when, through [`Out`]; it works on a copy of the page of its own, as the action's `self` does
    /// not outlive the action.
    ///
    /// ```ignore
    /// let mut view = self.clone();
    /// Effect::stream(|out| async move {
    ///     out.view(&view).await;             // the page, drawn
    ///     view.answer.push_str("There are ");
    ///     out.state(&view).await;            // only its state
    ///     Ok(())
    /// })
    /// ```
    pub fn stream<F, Fut>(work: F) -> Self
    where
        F: FnOnce(Out) -> Fut,
        Fut: Future<Output = Result<(), ActionError>> + Send + 'static,
    {
        let frames = Frames::default();
        let work = Box::pin(work(Out(frames.clone())));
        Self::Stream(Answers { frames, work: Some(work) })
    }
    pub fn navigate(route: impl Into<String>) -> Self {
        Self::Command(UiCommand::navigate_to(route))
    }
}

type Frames = Arc<Mutex<VecDeque<Frame>>>;
type Work = std::pin::Pin<Box<dyn Future<Output = Result<(), ActionError>> + Send>>;

/// One answer of a stream: the page drawn, or only its state.
pub(crate) enum Frame {
    View(Arc<dyn Model>),
    State(Arc<dyn Model>),
}

/// Where the work of an [`Effect::stream`] says what the browser gets.
pub struct Out(Frames);

impl Out {
    /// The page, drawn with what `page` holds now.
    pub async fn view<T: Model + Clone>(&self, page: &T) {
        self.send(Frame::View(Arc::new(page.clone()))).await;
    }

    /// Only the state of `page`: nothing is drawn again.
    pub async fn state<T: Model + Clone>(&self, page: &T) {
        self.send(Frame::State(Arc::new(page.clone()))).await;
    }

    // The work waits here until its answer has been taken.
    async fn send(&self, frame: Frame) {
        self.0.lock().unwrap_or_else(PoisonError::into_inner).push_back(frame);
        let mut taken = false;
        poll_fn(|context| {
            if std::mem::replace(&mut taken, true) {
                return Poll::Ready(());
            }
            context.waker().wake_by_ref();
            Poll::Pending
        })
        .await;
    }
}

/// The answers of an [`Effect::stream`], as they come.
pub struct Answers {
    frames: Frames,
    work: Option<Work>,
}

impl std::fmt::Debug for Answers {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str("Answers")
    }
}

impl Answers {
    /// The next one, running the work as far as it takes; none when it has ended.
    pub(crate) async fn next(&mut self) -> Option<Result<Frame, ActionError>> {
        poll_fn(|context| {
            let taken = || self.frames.lock().unwrap_or_else(PoisonError::into_inner).pop_front();
            if let Some(frame) = taken() {
                return Poll::Ready(Some(Ok(frame)));
            }
            let Some(work) = self.work.as_mut() else { return Poll::Ready(None) };
            match work.as_mut().poll(context) {
                Poll::Ready(ended) => {
                    self.work = None;
                    match ended {
                        Err(why) => Poll::Ready(Some(Err(why))),
                        Ok(()) => Poll::Ready(taken().map(Ok)),
                    }
                }
                Poll::Pending => taken().map_or(Poll::Pending, |frame| Poll::Ready(Some(Ok(frame)))),
            }
        })
        .await
    }
}

/// Everything an action may return.
#[diagnostic::on_unimplemented(
    message = "an action cannot return `{Self}`",
    note = "it can return: (), Effect, Message, UiCommand, a Document, a Component, a String (shown as a message), a Vec or an Option of them, or a Result of any"
)]
pub trait IntoEffect {
    fn into_effect(self) -> Result<Effect, ActionError>;
}

impl IntoEffect for Effect {
    fn into_effect(self) -> Result<Effect, ActionError> {
        Ok(self)
    }
}
impl IntoEffect for () {
    fn into_effect(self) -> Result<Effect, ActionError> {
        Ok(Effect::None)
    }
}
impl<T: Into<Effect>> IntoEffect for Option<T> {
    fn into_effect(self) -> Result<Effect, ActionError> {
        Ok(self.map_or(Effect::None, Into::into))
    }
}
impl<T: Into<Effect>> IntoEffect for Vec<T> {
    fn into_effect(self) -> Result<Effect, ActionError> {
        Ok(Effect::Many(self.into_iter().map(Into::into).collect()))
    }
}
impl<T: IntoEffect, E: Into<ActionError>> IntoEffect for Result<T, E> {
    fn into_effect(self) -> Result<Effect, ActionError> {
        self.map_err(Into::into)?.into_effect()
    }
}
macro_rules! effects {
    ($($ty:ty => $make:expr;)*) => {$(
        impl From<$ty> for Effect {
            fn from(value: $ty) -> Self {
                #[allow(clippy::redundant_closure_call)]
                ($make)(value)
            }
        }
        impl IntoEffect for $ty {
            fn into_effect(self) -> Result<Effect, ActionError> {
                Ok(self.into())
            }
        }
    )*};
}
effects! {
    Message => Effect::Message;
    UiCommand => Effect::Command;
    Document => Effect::Document;
    Component => Effect::Show;
    crate::component::Drawer => |c| Effect::Show(Component::from(c));
    crate::component::Dialog => |c| Effect::Show(Component::from(c));
    crate::component::ActionPanel => |c| Effect::Show(Component::from(c));
    PageBanner => |b| Effect::Banners { banners: vec![b], append: false };
    String => |text: String| Effect::Message(Message::new(text));
    &str => |text: &str| Effect::Message(Message::new(text));
}

/// A notice the user sees after an action.
#[derive(Debug, Clone, Default)]
pub struct Message {
    text: String,
    variant: Option<&'static str>,
    title: String,
    duration: Option<i64>,
    /// `None`: the renderer's own place.
    position: Option<String>,
    undo: Option<(String, String, Option<Value>)>,
    persistence: Option<String>,
    key: Option<String>,
    actions: Vec<wire::MessageActionDto>,
    /// field → message, in the order written.
    field_errors: Map<String, Value>,
}

impl Message {
    pub fn new(text: impl Into<String>) -> Self {
        Self { text: text.into(), position: Some("middle".into()), ..Self::default() }
    }
    fn of(variant: &'static str, duration: i64, text: impl Into<String>) -> Self {
        Self { text: text.into(), variant: Some(variant), duration: Some(duration), ..Self::default() }
    }
    pub fn success(text: impl Into<String>) -> Self {
        Self::of("success", 3000, text)
    }
    pub fn info(text: impl Into<String>) -> Self {
        Self::of("info", 3000, text)
    }
    pub fn warning(text: impl Into<String>) -> Self {
        Self::of("warning", 3000, text)
    }
    pub fn error(text: impl Into<String>) -> Self {
        Self::of("error", 0, text)
    }
    /// A field of the form is wrong, and only the server can tell ("that email is already used"): the field says it
    /// in its place, like one of the form's own rules, until it is edited or the form is sent again. `field` is the
    /// name of the field in the form, as it travels (`userName`).
    pub fn invalid(field: impl Into<String>, text: impl Into<String>) -> Self {
        Self::invalid_fields([(field.into(), text.into())])
    }
    /// Several fields are wrong: the name of each and what it has to say, in the order given.
    pub fn invalid_fields<F: Into<String>, T: Into<String>>(errors: impl IntoIterator<Item = (F, T)>) -> Self {
        let mut out = Self { variant: Some("error"), duration: Some(0), ..Self::default() };
        out.field_errors = errors.into_iter().map(|(f, t)| (f.into(), Value::String(t.into()))).collect();
        out.text = listed(&out.field_errors);
        out
    }
    /// The same message, naming one more field that is wrong.
    pub fn with_field_error(mut self, field: impl Into<String>, text: impl Into<String>) -> Self {
        // the text is the list of the fields' messages unless somebody wrote another
        let was_listed = listed(&self.field_errors) == self.text;
        self.field_errors.insert(field.into(), Value::String(text.into()));
        if was_listed {
            self.text = listed(&self.field_errors);
        }
        self
    }
    pub fn title(mut self, title: impl Into<String>) -> Self {
        self.title = title.into();
        self
    }
    /// Milliseconds on screen; 0 until it is closed.
    pub fn duration(mut self, millis: i64) -> Self {
        self.duration = Some(millis);
        self
    }
    pub fn position(mut self, position: impl Into<String>) -> Self {
        self.position = Some(position.into());
        self
    }
    /// `toast`, `sticky` or `inbox`.
    pub fn persistence(mut self, persistence: impl Into<String>) -> Self {
        self.persistence = Some(persistence.into());
        self
    }
    /// A later message with the same key takes the place of this one.
    pub fn key(mut self, key: impl Into<String>) -> Self {
        self.key = Some(key.into());
        self
    }
    pub fn undo(mut self, label: impl Into<String>, action_id: impl Into<String>, parameters: Option<Value>) -> Self {
        self.undo = Some((label.into(), action_id.into(), parameters));
        self
    }
    pub fn action(mut self, action: wire::MessageActionDto) -> Self {
        self.actions.push(action);
        self
    }

    pub(crate) fn is_error(&self) -> bool {
        self.variant == Some("error")
    }
    pub(crate) fn wire(&self) -> Value {
        let variant = self.variant.unwrap_or("success");
        let persistence = self.persistence.clone().unwrap_or_else(|| if variant == "error" { "sticky" } else { "toast" }.into());
        let duration = if persistence == "sticky" { 0 } else { self.duration.unwrap_or(5000) };
        let mut actions = serde_json::to_value(&self.actions).unwrap_or_default();
        if let (Some((label, id, parameters)), Some(list)) = (&self.undo, actions.as_array_mut())
            && !list.iter().any(|a| a["actionId"] == **id)
        {
            list.push(json!({"label": label, "actionId": id, "parameters": parameters, "style": "undo"}));
        }
        let (label, id, parameters) = self.undo.clone().map_or((None, None, None), |(l, i, p)| (Some(l), Some(i), p));
        let mut out = json!({
            "variant": variant, "position": self.position, "title": self.title, "text": self.text, "duration": duration,
            "undoLabel": label, "undoActionId": id, "undoParameters": parameters, "persistence": persistence, "key": self.key,
            "actions": actions,
        });
        if !self.field_errors.is_empty() {
            out["fieldErrors"] = Value::Object(self.field_errors.clone());
        }
        out
    }
}

fn listed(errors: &Map<String, Value>) -> String {
    errors.values().filter_map(Value::as_str).collect::<Vec<_>>().join("\n")
}

/// Something the browser does besides drawing.
#[derive(Debug, Clone)]
pub struct UiCommand {
    kind: &'static str,
    data: Value,
}

impl UiCommand {
    /// `run_action("search", …)` with no target.
    pub(crate) fn is_search(&self) -> bool {
        self.kind == "RunAction" && self.data["actionId"] == "search" && self.data["targetComponentId"].is_null()
    }
    pub fn navigate_to(route: impl Into<String>) -> Self {
        Self { kind: "NavigateTo", data: route.into().into() }
    }
    pub fn set_window_title(title: impl Into<String>) -> Self {
        Self { kind: "SetWindowTitle", data: title.into().into() }
    }
    pub fn close_modal() -> Self {
        Self { kind: "CloseModal", data: Value::Null }
    }
    pub fn close_modal_with(event: impl Into<String>, detail: Value) -> Self {
        Self { kind: "CloseModal", data: json!({"eventName": event.into(), "detail": detail}) }
    }
    pub fn dispatch_event(name: impl Into<String>, detail: Value) -> Self {
        Self { kind: "DispatchEvent", data: json!({"eventName": name.into(), "detail": detail}) }
    }
    pub fn mark_as_dirty() -> Self {
        Self { kind: "MarkAsDirty", data: Value::Null }
    }
    pub fn mark_as_clean() -> Self {
        Self { kind: "MarkAsClean", data: Value::Null }
    }
    pub fn push_state_to_history(route: impl Into<String>) -> Self {
        Self { kind: "PushStateToHistory", data: route.into().into() }
    }
    pub fn run_action(action_id: impl Into<String>, parameters: Value) -> Self {
        Self { kind: "RunAction", data: json!({"actionId": action_id.into(), "parameters": parameters}) }
    }
    /// The browser saves these bytes as a file.
    pub fn download_file(filename: impl Into<String>, media_type: impl Into<String>, content: impl AsRef<[u8]>) -> Self {
        let content = base64::engine::general_purpose::STANDARD.encode(content);
        Self { kind: "DownloadFile", data: json!({"filename": filename.into(), "mimeType": media_type.into(), "base64Content": content}) }
    }
    /// Moves the focus to a field (its id: `"amount"`) or to any component with that id, and brings it into view.
    pub fn focus(target_id: impl Into<String>) -> Self {
        Self { kind: "Focus", data: target_id.into().into() }
    }
    /// Said by screen readers, not shown.
    pub fn announce(text: impl Into<String>) -> Self {
        Self { kind: "Announce", data: json!({"text": text.into(), "assertive": false}) }
    }
    /// Interrupt the screen reader for an urgent announcement.
    pub fn announce_assertive(text: impl Into<String>) -> Self {
        Self { kind: "Announce", data: json!({"text": text.into(), "assertive": true}) }
    }
    pub(crate) fn wire(&self, target: &str) -> Value {
        json!({"targetComponentId": target, "type": self.kind, "data": self.data})
    }
}

/// A notice at the top of the page.
#[derive(Debug, Clone, Default)]
pub struct PageBanner {
    pub theme: String,
    pub title: String,
    pub description: String,
    pub closeable: bool,
    pub timeout_seconds: i64,
}

impl PageBanner {
    /// `theme` is INFO, SUCCESS, WARNING or DANGER.
    pub fn new(theme: impl Into<String>, title: impl Into<String>) -> Self {
        Self { theme: theme.into(), title: title.into(), ..Self::default() }
    }
    pub fn description(mut self, text: impl Into<String>) -> Self {
        self.description = text.into();
        self
    }
    pub fn closeable(mut self) -> Self {
        self.closeable = true;
        self
    }
    pub fn timeout_seconds(mut self, seconds: i64) -> Self {
        self.timeout_seconds = seconds;
        self
    }
}

/// An error whose text is for the user. Any other error an action returns is logged, and the user reads a
/// reference to it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct UserError {
    pub title: Option<String>,
    pub message: String,
}

impl UserError {
    pub fn new(message: impl Into<String>) -> Self {
        Self { title: None, message: message.into() }
    }
    pub fn titled(title: impl Into<String>, message: impl Into<String>) -> Self {
        Self { title: Some(title.into()), message: message.into() }
    }
}
impl std::fmt::Display for UserError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(&self.message)
    }
}
impl std::error::Error for UserError {}

/// The caller may not do this: HTTP 403, with no reason for them and one in the log.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Forbidden(pub String);
impl std::fmt::Display for Forbidden {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(&self.0)
    }
}
impl std::error::Error for Forbidden {}

/// Any error, as `?` makes it.
#[derive(Debug)]
pub struct ActionError(pub(crate) Box<dyn std::error::Error + Send + Sync>);

impl<E: std::error::Error + Send + Sync + 'static> From<E> for ActionError {
    fn from(error: E) -> Self {
        Self(Box::new(error))
    }
}

impl ActionError {
    /// From what is not a `std::error::Error`: `load().map_err(ActionError::new)?` for one of `anyhow`, a boxed error or a
    /// text. It goes to the log; what is for the user is a `UserError`.
    pub fn new(error: impl Into<Box<dyn std::error::Error + Send + Sync>>) -> Self {
        Self(error.into())
    }

    /// The error, or one that caused it, of type `E`.
    pub fn find<E: std::error::Error + 'static>(&self) -> Option<&E> {
        let mut error: Option<&(dyn std::error::Error + 'static)> = Some(&*self.0);
        while let Some(e) = error {
            if let Some(found) = e.downcast_ref() {
                return Some(found);
            }
            error = e.source();
        }
        None
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_urgent_announcements_interrupt() {
        for (command, urgent) in [(UiCommand::announce("Saved"), false), (UiCommand::announce_assertive("Offline"), true)] {
            let text = if urgent { "Offline" } else { "Saved" };
            assert_eq!(command.wire("page"), json!({"targetComponentId": "page", "type": "Announce", "data": {"text": text, "assertive": urgent}}));
        }
    }
}
