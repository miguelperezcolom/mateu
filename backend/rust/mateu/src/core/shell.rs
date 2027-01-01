//! What the shell asks once it is drawn: the inbox of the caller, and what the command palette finds.

use super::access;
use super::build::said;
use super::increment::Increment;
use super::request::{Answer, Exchange};
use super::state::random_id;
use super::way::text_of;
use crate::Model;
use crate::component::Json;
use crate::effect::{ActionError, Effect, Forbidden, UserError};
use crate::hooks::AppPage;
use crate::inbox::{AnyNotifications, AppNotification, InboxStore};
use serde_json::{Value, json};

const SEARCH: &str = "_globalsearch";
const INBOX: &str = "_notifications-";
/// What a selector of the header offers, as the user types.
const CONTEXT: &str = "_appcontext-search-";

/// The caller's inbox in one request: the entries the application says, and the ones kept for the caller.
struct Inbox<'a> {
    ex: Exchange<'a>,
    own: Option<&'a dyn AnyNotifications>,
    /// Of nobody, nothing is kept.
    kept: Option<(&'a dyn InboxStore, &'a str)>,
}

impl Inbox<'_> {
    async fn said(&self) -> Result<Vec<AppNotification>, ActionError> {
        match self.own {
            Some(own) => own.notifications(self.ex.request).await,
            None => Ok(vec![]),
        }
    }

    /// What the application says comes first, and wins.
    async fn entries(&self) -> Result<(Vec<AppNotification>, Vec<AppNotification>), ActionError> {
        let said = self.said().await?;
        let mut kept = match self.kept {
            Some((store, user)) => store.list(user).await?,
            None => vec![],
        };
        kept.retain(|entry| said.iter().all(|s| s.id != entry.id));
        Ok((said, kept))
    }

    /// The ids of the request that are the caller's: the application's, and the kept ones.
    async fn chosen(&self) -> Result<(Vec<String>, Vec<String>), ActionError> {
        let (said, kept) = self.entries().await?;
        let ids = self.ex.rq.parameters.get("ids");
        let all_unread = ids.is_some_and(|ids| ids == "all") && self.ex.rq.action_id == "_notifications-read";
        let named: Vec<String> = match ids {
            Some(Value::Array(ids)) => ids.iter().map(text_of).collect(),
            Some(Value::Null) | None => vec![],
            Some(id) => vec![text_of(id)],
        };
        let of = |entries: Vec<AppNotification>| {
            entries.into_iter().filter(|e| if all_unread { e.unread } else { named.contains(&e.id) }).map(|e| e.id).collect::<Vec<_>>()
        };
        Ok((of(said), of(kept)))
    }
}

/// A moment as an entry of the inbox says it: in the server's local time, as Java says it.
fn now() -> String {
    chrono::Local::now().format("%Y-%m-%d %H:%M").to_string()
}

/// A moment in UTC, as in ISO 8601.
pub fn moment(seconds: u64) -> String {
    let (days, of_day) = ((seconds / 86_400) as i64, seconds % 86_400);
    // The civil date of a day count: https://howardhinnant.github.io/date_algorithms.html
    let z = days + 719_468;
    let (era, day) = (z.div_euclid(146_097), z.rem_euclid(146_097));
    let year = (day - day / 1460 + day / 36_524 - day / 146_096) / 365;
    let of_year = day - (365 * year + year / 4 - year / 100);
    let month = (5 * of_year + 2) / 153;
    let (d, m) = (of_year - (153 * month + 2) / 5 + 1, if month < 10 { month + 3 } else { month - 9 });
    let year = year + era * 400 + i64::from(m <= 2);
    format!("{year:04}-{m:02}-{d:02}T{:02}:{:02}:{:02}Z", of_day / 3600, of_day / 60 % 60, of_day % 60)
}

impl<'a> Exchange<'a> {
    /// The name the caller's own things are kept under; nobody has none.
    pub fn user(&self) -> Option<&'a str> {
        said(self.request.identity.as_ref().map(|who| who.name.as_str()))
    }

    pub fn data(&self, name: &str, value: Value) -> Increment {
        let mut data = Json::new();
        data.insert(name.into(), value);
        Increment::fragment(json!({"targetComponentId": self.rq.initiator, "data": data, "action": "Replace"}))
    }

    /// The answer to what the shell asks: only the application's own struct says it.
    pub async fn asked_by_the_shell(&self) -> Answer {
        let id = self.rq.action_id.as_str();
        if id != SEARCH && !id.starts_with(INBOX) && !id.starts_with(CONTEXT) {
            return Ok(None);
        }
        let registry = self.mateu.registry();
        let named = self.rq.server_side_type.as_deref().and_then(|t| registry.by_name(t));
        let app = named.or(registry.app()).filter(|page| page.app.is_some());
        if let (Some(field), None, None) = (id.strip_prefix(CONTEXT), app, named)
            && let Some((_, shell)) = self.authored_app()?
        {
            let drawing = self.drawing();
            return self.options_of(field, shell["contextSelectors"].as_array().into_iter().flatten().map(|s| drawing.shell_selector(s)).collect()).map(Some);
        }
        let app = app.ok_or_else(|| Forbidden(format!("'{}' is of an application, and none is named", id.chars().take(120).collect::<String>())))?;
        access::ensure_may_open(self.who(), app)?;
        let mut model = (app.create)();
        model.open(self.request);
        let facets = model.facets();
        if let Some(field) = id.strip_prefix(CONTEXT) {
            let shell = facets.app.and_then(AppPage::shell).and_then(|s| serde_json::to_value(&s.wire).ok()).unwrap_or_default();
            return self.options_of(field, self.drawing().selectors(app, facets.app, &shell)).map(Some);
        }
        if id == SEARCH {
            let search = facets.global_search.ok_or_else(|| UserError::new("This application has no global search"))?;
            let text = self.rq.parameters.get("searchText").map(text_of).unwrap_or_default();
            let hits = search.global_search(&text, self.request).await?;
            return Ok(Some(self.data(SEARCH, hits.iter().map(|h| h.wire()).collect())));
        }
        let has_inbox = facets.notifications.is_some() || facets.app.is_some_and(|a| a.has_notifications());
        if !has_inbox && !app.app.as_ref().is_some_and(|a| a.inbox) {
            return Err(UserError::new("This application has no notifications").into());
        }
        let kept = self.user().map(|user| (self.mateu.inbox(), user));
        self.inbox(&*model, Inbox { ex: *self, own: facets.notifications, kept }).await.map(Some)
    }

    /// The options of one of the selectors the caller has, whose label has what they wrote.
    fn options_of(&self, field: &str, selectors: Vec<Value>) -> Result<Increment, ActionError> {
        let selector = selectors.iter().find(|s| s["fieldName"] == field);
        let selector =
            selector.ok_or_else(|| UserError::new(format!("{} is not a context selector of this app", field.chars().take(120).collect::<String>())))?;
        let wanted = self.rq.parameters.get("searchText").filter(|v| !v.is_null()).map(text_of).unwrap_or_default().trim().to_lowercase();
        let options = selector["options"].as_array().into_iter().flatten();
        let found = options.filter(|o| o["label"].as_str().unwrap_or_default().to_lowercase().contains(&wanted));
        let content: Vec<Value> = found.map(|o| json!({"value": o["value"], "label": o["label"]})).collect();
        let count = content.len();
        Ok(self.data(&format!("_appcontext_{field}"), json!({"content": content, "totalElements": count, "pageSize": count, "pageNumber": 0})))
    }

    async fn inbox(&self, app: &dyn Model, inbox: Inbox<'_>) -> Result<Increment, ActionError> {
        let rq = self.rq;
        let named = |name: &str| rq.parameters.get(name).filter(|v| !v.is_null()).map(text_of);
        let mut answer = Increment::default();
        match rq.action_id.as_str() {
            "_notifications-list" => {}
            "_notifications-open" => {
                let (Some(own), Some(id)) = (inbox.own, named("id")) else { return Ok(answer) };
                if !inbox.said().await?.iter().any(|e| e.id == id && e.has_detail) {
                    return Ok(answer);
                }
                let effect = own.detail(&id, self.request).await?;
                return Ok(self.told(app, effect));
            }
            "_notifications-read" => {
                let (said, kept) = inbox.chosen().await?;
                if let Some(own) = inbox.own.filter(|_| !said.is_empty()) {
                    own.mark_read(&said, self.request).await?;
                }
                if let Some((store, user)) = inbox.kept.filter(|_| !kept.is_empty()) {
                    store.mark_read(user, &kept).await?;
                }
            }
            "_notifications-dismiss" => {
                let (said, kept) = inbox.chosen().await?;
                if let Some(own) = inbox.own.filter(|_| !said.is_empty()) {
                    own.dismiss(&said, self.request).await?;
                }
                if let Some((store, user)) = inbox.kept.filter(|_| !kept.is_empty()) {
                    store.dismiss(user, &kept).await?;
                }
            }
            "_notifications-act" => {
                let (Some(id), Some(action)) = (named("id"), named("actionId")) else {
                    return Err(UserError::new("Which notification, and which action?").into());
                };
                let offers = |e: &AppNotification| e.id == id && e.actions.iter().any(|a| a.action_id.as_ref() == Some(&action));
                let own = match inbox.own {
                    Some(own) if inbox.said().await?.iter().any(offers) => own,
                    _ => return Err(Forbidden("the caller's inbox has no entry offering that action".into()).into()),
                };
                self.about_to_run(Some(app.meta()), &[&action, &self.rq.action_id]).await?;
                answer = self.told(app, own.act(&id, &action, self.request).await?);
            }
            _ => return Err(Forbidden("no such action on an inbox".into()).into()),
        }
        let (said, kept) = inbox.entries().await?;
        Ok(answer.and(self.data("_notifications", said.iter().chain(&kept).map(AppNotification::wire).collect())))
    }

    /// What the application answered. There is no page under it to draw again.
    fn told(&self, app: &dyn Model, effect: Effect) -> Increment {
        self.answer(&self.drawing(), app, effect.without_refresh().1)
    }

    /// Keeps the messages for the inbox of the caller, who finds them there in any session.
    pub async fn kept_messages(&self, mut answer: Increment) -> Increment {
        let Some(user) = self.user() else { return answer };
        for message in answer.messages.iter_mut().filter(|m| m["persistence"] == "inbox") {
            let text = |name: &str| said(message[name].as_str()).map(String::from);
            let id = text("key").unwrap_or_else(|| format!("inbox-{}", random_id()));
            // The actions of the message are of a screen that is no longer there: only the ones that go somewhere stay.
            let actions = message["actions"].as_array().into_iter().flatten().filter(|a| said(a["route"].as_str()).is_some());
            let entry = AppNotification {
                title: text("title").or_else(|| text("text")).unwrap_or_default(),
                text: text("title").and_then(|_| text("text")),
                when: Some(now()),
                variant: text("variant"),
                actions: actions.filter_map(|a| serde_json::from_value(json!({"label": a["label"], "route": a["route"], "style": a["style"]})).ok()).collect(),
                ..AppNotification::new(id.clone(), "")
            };
            message["key"] = id.into();
            // What the action did is done: the user reads the message all the same.
            match self.mateu.inbox().add(user, entry.clone()).await {
                // Their other sessions see it now.
                Ok(()) => {
                    self.mateu.tell_the_phones(user, (&entry).into()).await;
                    self.mateu.live().notify(user, entry);
                }
                Err(why) => self.mateu.log(&format!("A message could not be kept in the inbox: {} [ref {}]", why.0, self.request.correlation_id)),
            }
        }
        answer
    }
}

#[cfg(test)]
mod tests {
    #[test]
    fn a_moment_is_said_in_utc() {
        assert_eq!(super::moment(951_782_400), "2000-02-29T00:00:00Z");
        assert_eq!(super::moment(1_798_588_799), "2026-12-29T23:59:59Z");
    }

    #[test]
    fn an_entry_of_the_inbox_says_the_local_time() {
        let local = || chrono::Local::now().format("%Y-%m-%d %H:%M").to_string();
        let (before, said, after) = (local(), super::now(), local());
        assert!(said == before || said == after, "{said}");
    }
}
