//! One change for each `Idempotency-Key`. The key is claimed where the change is about to be made, after every check:
//! who may not make it is refused, and never reads the answer another request had.

use super::errors;
use super::request::Rq;
use super::timer::sleep;
use crate::component::Json;
use crate::context::RequestContext;
use crate::effect::{ActionError, UserError};
use crate::idempotency::{Claim, IdempotencyStore, number};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use std::sync::atomic::{AtomicBool, Ordering::Relaxed};
use std::time::{Duration, Instant};

/// How often it is asked whether the first one has finished.
const LOOK: Duration = Duration::from_millis(50);

/// The answer the key already had, on its way out as an error.
#[derive(Debug)]
pub struct Answered(pub Value);
impl std::fmt::Display for Answered {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str("already answered")
    }
}
impl std::error::Error for Answered {}

struct Key {
    of: String,
    caller: String,
    request: String,
}

/// The key of a request, if it has one.
pub struct Once<'a> {
    store: &'a dyn IdempotencyStore,
    key: Option<Key>,
    claimed: AtomicBool,
    failed: AtomicBool,
}

pub fn sha(value: &Value) -> String {
    Sha256::digest(value.to_string()).iter().map(|b| format!("{b:02x}")).collect()
}

/// The same for the same members in another order.
fn sorted(value: &Value) -> Value {
    match value {
        Value::Object(members) => {
            let mut names: Vec<_> = members.iter().collect();
            names.sort_by_key(|(name, _)| *name);
            Value::Object(names.into_iter().map(|(name, value)| (name.clone(), sorted(value))).collect())
        }
        Value::Array(all) => all.iter().map(sorted).collect(),
        other => other.clone(),
    }
}

/// What a request says, whatever the order it says it in.
pub fn fingerprint(rq: &Rq) -> String {
    let of = |json: &Json| sorted(&Value::Object(json.clone()));
    sha(&json!([of(&rq.component_state), of(&rq.parameters)]))
}

/// With anything else it is as if it had not come.
fn is_key(key: &str) -> bool {
    (8..=128).contains(&key.len()) && key.bytes().all(|b| b.is_ascii_alphanumeric() || b"_-:.".contains(&b))
}

impl<'a> Once<'a> {
    pub fn new(store: &'a dyn IdempotencyStore, rq: &Rq, request: &RequestContext) -> Self {
        let key = request.idempotency_key.as_deref().map(str::trim).filter(|k| is_key(k)).map(|key| {
            // With other roles it is not the same caller: what they were answered is not for them now.
            let who = crate::http::digest_of(request.identity.as_ref());
            let nobody = request.identity.as_ref().is_none_or(|who| who.name.trim().is_empty());
            Key {
                of: sha(&json!([who, rq.server_side_type, rq.route.trim_matches('/'), rq.action_id, key])),
                caller: sha(&json!([who, request.client_address.as_ref().filter(|_| nobody)])),
                request: fingerprint(rq),
            }
        });
        Self { store, key, claimed: AtomicBool::new(false), failed: AtomicBool::new(false) }
    }

    /// To be called where the change is about to be made. An error is not for the application: it goes up as it is.
    pub async fn claim(&self) -> Result<(), ActionError> {
        let Some(key) = &self.key else { return Ok(()) };
        if self.claimed.load(Relaxed) {
            return Ok(());
        }
        let busy = || UserError::titled("Too many pending requests", "The server is still processing too many requests. Try again in a moment.");
        let until = Instant::now() + Duration::from_secs(number("MATEU_IDEMPOTENCY_JOIN_SECONDS", 60));
        loop {
            match self.store.claim(&key.of, &key.caller, &key.request).await? {
                Claim::Mine => {
                    self.claimed.store(true, Relaxed);
                    return Ok(());
                }
                Claim::Running if Instant::now() < until => sleep(LOOK).await,
                Claim::Running | Claim::Busy => return Err(busy().into()),
                Claim::Answered(answer) => return Err(Answered(serde_json::from_str(&answer)?).into()),
                Claim::Reused => {
                    let text = "This key was already used for a different request. Send this one with a new key.";
                    return Err(UserError::titled("Idempotency key reused", text).into());
                }
            }
        }
    }

    /// The change failed, and the answer says it in the page and not in a message.
    pub fn failed(&self) {
        self.failed.store(true, Relaxed);
    }

    /// The request ended. What told the user about an error is not remembered: they can try again.
    pub async fn finish(&self, answer: Option<&Value>) -> Result<(), ActionError> {
        let Some(key) = self.key.as_ref().filter(|_| self.claimed.swap(false, Relaxed)) else { return Ok(()) };
        let failed = |answer: &Value| answer["messages"].as_array().is_some_and(|all| all.iter().any(|m| m["variant"] == "error"));
        let answer = answer.filter(|a| !self.failed.load(Relaxed) && !failed(a)).map(Value::to_string);
        // A store that panics does not take the answer with it.
        errors::caught(self.store.finish(&key.of, answer)).await
    }
}

impl Drop for Once<'_> {
    fn drop(&mut self) {
        if let Some(key) = &self.key
            && self.claimed.swap(false, Relaxed)
        {
            self.store.abandoned(&key.of);
        }
    }
}
