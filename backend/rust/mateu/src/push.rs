//! Messages to the phones of a user, also when the application is not open there.
//!
//! The phone gives its token when it opens an application with `app(…, os_notifications = true)`. What sends the messages
//! is yours, or Expo's service ([`ExpoPush`]); each message kept in the inbox of a user goes to their phones by itself.
//!
//! ```
//! # use mateu::{Mateu, push::{ExpoPush, Push, PushMessage}, definitions::Fetched};
//! let push = Push::new(ExpoPush::new(|_call| async { Ok(Fetched::default()) }));
//! let app = Mateu::new().push(push.clone()).build();
//! // And from your own code: push.send("ana", PushMessage::new("Your report is ready")).await
//! ```

use crate::component::Json;
use crate::definitions::{Fetch, Fetched, Fetcher};
use crate::effect::{ActionError, Pending};
use crate::inbox::AppNotification;
use serde_json::{Value, json};
use std::collections::{HashMap, VecDeque};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};
use std::time::Duration;

/// Where a message reaches one phone.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct PushToken {
    pub token: String,
    /// `ios`, `android` or `web`.
    pub platform: Option<String>,
    pub device_id: Option<String>,
    /// The address the phone knows this application by.
    pub ui: Option<String>,
}

#[derive(Debug, Clone, Default, PartialEq)]
pub struct PushMessage {
    pub title: String,
    pub text: Option<String>,
    /// What a touch on it opens.
    pub route: Option<String>,
    /// Another one with the same id takes its place.
    pub id: Option<String>,
    pub data: Json,
}

impl PushMessage {
    pub fn new(title: impl Into<String>) -> Self {
        Self { title: title.into(), ..Self::default() }
    }
    pub fn text(mut self, text: impl Into<String>) -> Self {
        self.text = Some(text.into());
        self
    }
    pub fn route(mut self, route: impl Into<String>) -> Self {
        self.route = Some(route.into());
        self
    }
}

/// What an entry of the inbox says on a phone.
impl From<&AppNotification> for PushMessage {
    fn from(entry: &AppNotification) -> Self {
        let filled = |route: &Option<String>| route.clone().filter(|r| !r.is_empty());
        Self {
            title: entry.title.clone(),
            text: entry.text.clone(),
            route: filled(&entry.route).or_else(|| entry.actions.iter().find_map(|a| filled(&a.route))),
            id: Some(entry.id.clone()),
            data: Json::new(),
        }
    }
}

/// What came of sending one.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct PushResult {
    pub accepted: usize,
    /// The tokens the service no longer knows: they are forgotten.
    pub unregistered: Vec<String>,
    /// For the log.
    pub problems: Vec<String>,
}

/// What sends the messages.
pub trait PushSender: Send + Sync {
    fn send<'a>(&'a self, message: &'a PushMessage, tokens: &'a [PushToken]) -> Pending<'a, PushResult>;
}

/// Where the tokens are, for each user by name; those of who has none, by [`Push::session`].
pub trait PushTokens: Send + Sync {
    /// It takes the place of the same token, and of another of the same device and address, whoever had them.
    fn register<'a>(&'a self, owner: &'a str, token: PushToken) -> Pending<'a, ()>;
    fn unregister<'a>(&'a self, token: &'a str) -> Pending<'a, ()>;
    fn of<'a>(&'a self, owner: &'a str) -> Pending<'a, Vec<PushToken>>;
}

/// The tokens in the memory of the process: the last 10 of each of the last 10,000 users.
#[derive(Debug, Default)]
pub struct InMemoryPushTokens(Mutex<Tokens>);

#[derive(Debug, Default)]
struct Tokens {
    of: HashMap<String, (u64, VecDeque<PushToken>)>,
    count: u64,
}

impl InMemoryPushTokens {
    pub const OF_AN_OWNER: usize = 10;
    pub const OWNERS: usize = 10_000;

    fn tokens(&self) -> MutexGuard<'_, Tokens> {
        self.0.lock().unwrap_or_else(PoisonError::into_inner)
    }
}

impl Tokens {
    fn forget(&mut self, gone: impl Fn(&PushToken) -> bool) {
        self.of.retain(|_, (_, tokens)| {
            tokens.retain(|t| !gone(t));
            !tokens.is_empty()
        });
    }
}

impl PushTokens for InMemoryPushTokens {
    fn register<'a>(&'a self, owner: &'a str, token: PushToken) -> Pending<'a, ()> {
        Box::pin(async move {
            let mut all = self.tokens();
            all.forget(|t| t.token == token.token || (t.device_id.is_some() && t.device_id == token.device_id && t.ui == token.ui));
            all.count += 1;
            let now = all.count;
            let (used, own) = all.of.entry(owner.into()).or_default();
            *used = now;
            own.push_back(token);
            if own.len() > Self::OF_AN_OWNER {
                own.pop_front();
            }
            if all.of.len() > Self::OWNERS
                && let Some(oldest) = all.of.iter().min_by_key(|(_, (used, _))| *used).map(|(name, _)| name.clone())
            {
                all.of.remove(&oldest);
            }
            Ok(())
        })
    }
    fn unregister<'a>(&'a self, token: &'a str) -> Pending<'a, ()> {
        Box::pin(async move {
            self.tokens().forget(|t| t.token == token);
            Ok(())
        })
    }
    fn of<'a>(&'a self, owner: &'a str) -> Pending<'a, Vec<PushToken>> {
        Box::pin(async move { Ok(self.tokens().of.get(owner).map(|(_, own)| own.iter().cloned().collect()).unwrap_or_default()) })
    }
}

struct Parts {
    sender: Box<dyn PushSender>,
    tokens: Box<dyn PushTokens>,
}

/// Sends messages to the phones of the users. Keep a clone of the one given to `Mateu::new().push(…)`.
#[derive(Clone)]
pub struct Push(Arc<Parts>);

impl std::fmt::Debug for Push {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str("Push")
    }
}

impl Push {
    /// With the tokens in the memory of the process.
    pub fn new(sender: impl PushSender + 'static) -> Self {
        Self::with_tokens(sender, InMemoryPushTokens::default())
    }
    pub fn with_tokens(sender: impl PushSender + 'static, tokens: impl PushTokens + 'static) -> Self {
        Self(Arc::new(Parts { sender: Box::new(sender), tokens: Box::new(tokens) }))
    }

    /// Who somebody with no name is: the session of their browser (`X-Session-Id`).
    pub fn session(id: &str) -> String {
        format!("session:{id}")
    }

    pub fn tokens(&self) -> &dyn PushTokens {
        &*self.0.tokens
    }

    /// To every phone of `owner`: the name of a user, or a [`Push::session`].
    pub async fn send(&self, owner: &str, message: impl Into<PushMessage>) -> Result<PushResult, ActionError> {
        let tokens = self.0.tokens.of(owner).await?;
        if owner.trim().is_empty() || tokens.is_empty() {
            return Ok(PushResult::default());
        }
        let result = self.0.sender.send(&message.into(), &tokens).await?;
        for gone in &result.unregistered {
            self.0.tokens.unregister(gone).await?;
        }
        Ok(result)
    }
}

/// Expo's push service, for the Mateu application of the stores and the ones built with it. It is called with the HTTP
/// client of your choice, as `MateuBuilder::fetcher`; `MateuBuilder::expo_push` uses that same one.
pub struct ExpoPush {
    fetcher: Arc<Fetcher>,
    url: String,
    access_token: Option<String>,
}

impl ExpoPush {
    pub const URL: &str = "https://exp.host/--/api/v2/push/send";
    const BATCH: usize = 100;

    pub fn new<F>(fetcher: impl Fn(Fetch) -> F + Send + Sync + 'static) -> Self
    where
        F: Future<Output = Result<Fetched, String>> + Send + 'static,
    {
        Self::over(Arc::new(move |fetch| Box::pin(fetcher(fetch))))
    }
    pub(crate) fn over(fetcher: Arc<Fetcher>) -> Self {
        Self { fetcher, url: Self::URL.into(), access_token: None }
    }
    pub fn url(mut self, url: impl Into<String>) -> Self {
        self.url = url.into();
        self
    }
    pub fn access_token(mut self, token: impl Into<String>) -> Self {
        self.access_token = Some(token.into());
        self
    }

    fn said(message: &PushMessage, token: &PushToken) -> Value {
        let mut data = message.data.clone();
        for (name, value) in [("ui", &token.ui), ("route", &message.route), ("id", &message.id)] {
            data.extend(value.as_deref().filter(|v| !v.is_empty()).map(|v| (name.to_string(), v.into())));
        }
        let title = if message.title.is_empty() { "Notification" } else { &message.title };
        let mut said = json!({"to": token.token, "title": title, "data": data, "sound": "default", "channelId": "mateu"});
        if let Some(text) = message.text.as_deref().filter(|t| !t.is_empty()) {
            said["body"] = text.into();
        }
        said
    }

    async fn batch(&self, message: &PushMessage, tokens: &[PushToken]) -> Result<Value, String> {
        let mut headers = vec![("Content-Type".to_string(), "application/json".to_string()), ("Accept".into(), "application/json".into())];
        headers.extend(self.access_token.as_ref().map(|token| ("Authorization".into(), format!("Bearer {token}"))));
        let body = tokens.iter().map(|token| Self::said(message, token)).collect::<Value>().to_string();
        let call = Fetch { method: "POST".into(), url: self.url.clone(), headers, body: Some(body), timeout: Duration::from_secs(30) };
        let answer = (self.fetcher)(call).await?;
        if !(200..300).contains(&answer.status) {
            return Err(format!("Expo answered {}", answer.status));
        }
        serde_json::from_str(&answer.body).map_err(|_| "Expo answered something that is not JSON".into())
    }
}

impl PushSender for ExpoPush {
    fn send<'a>(&'a self, message: &'a PushMessage, tokens: &'a [PushToken]) -> Pending<'a, PushResult> {
        Box::pin(async move {
            let mut out = PushResult::default();
            for some in tokens.chunks(Self::BATCH) {
                let answer = match self.batch(message, some).await {
                    Ok(answer) => answer,
                    // The others are sent all the same.
                    Err(why) => {
                        out.problems.push(format!("{} messages could not be sent: {why}", some.len()));
                        continue;
                    }
                };
                for (ticket, token) in answer["data"].as_array().into_iter().flatten().zip(some) {
                    if ticket["status"] == "ok" {
                        out.accepted += 1;
                    } else if ticket["details"]["error"] == "DeviceNotRegistered" {
                        out.unregistered.push(token.token.clone());
                    } else {
                        let why: String = ticket["message"].as_str().unwrap_or_default().chars().take(300).collect();
                        out.problems.push(format!("Expo refused a message: {why}"));
                    }
                }
            }
            Ok(out)
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn token(name: &str, device: Option<&str>) -> PushToken {
        PushToken { token: name.into(), device_id: device.map(String::from), ..PushToken::default() }
    }

    #[tokio::test]
    async fn a_phone_is_of_who_used_it_last() {
        let store = InMemoryPushTokens::default();
        store.register("ana", token("t1", Some("d1"))).await.unwrap();
        store.register("luis", token("t2", Some("d1"))).await.unwrap();
        assert!(store.of("ana").await.unwrap().is_empty());
        for n in 0..=InMemoryPushTokens::OF_AN_OWNER {
            store.register("luis", token(&format!("n{n}"), None)).await.unwrap();
        }
        let kept = store.of("luis").await.unwrap();
        assert_eq!((kept.len(), kept[0].token.as_str()), (InMemoryPushTokens::OF_AN_OWNER, "n1"));
    }
}
