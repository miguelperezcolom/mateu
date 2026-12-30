//! The phones of the caller: they give their tokens, and get what is kept in the inbox.

use super::errors;
use super::request::{Answer, Exchange};
use crate::Mateu;
use crate::effect::UserError;
use crate::push::{Push, PushMessage, PushToken};
use serde_json::{Value, json};

const REGISTER: &str = "_push-register";
const UNREGISTER: &str = "_push-unregister";

fn is_token(text: &str) -> bool {
    (1..=4096).contains(&text.len()) && text.bytes().all(|b| (0x21..=0x7e).contains(&b))
}

fn is_device(text: &str) -> bool {
    (1..=128).contains(&text.len()) && text.bytes().all(|b| b.is_ascii_alphanumeric() || b"._:-".contains(&b))
}

fn is_address(text: &str) -> bool {
    let host = ["http://", "https://"].iter().find_map(|scheme| text.strip_prefix(scheme));
    text.len() <= 2048
        && host.is_some_and(|h| h.starts_with(|c: char| c.is_alphanumeric() || c == '['))
        && !text.contains(|c: char| c.is_whitespace() || c.is_control())
}

impl Exchange<'_> {
    pub async fn asked_by_a_phone(&self) -> Answer {
        let id = self.rq.action_id.as_str();
        if id != REGISTER && id != UNREGISTER {
            return Ok(None);
        }
        let text = |name: &str| self.rq.parameter(name).map(str::trim).unwrap_or_default();
        let token = text("token");
        if !is_token(token) {
            return Err(UserError::new("A push token is needed.").into());
        }
        let session = self.request.session_id.as_deref().map(str::trim).filter(|id| !id.is_empty() && id.len() <= 128).map(Push::session);
        let owner = self.user().map(String::from).or(session);
        let mut registered = false;
        // With nothing that sends, it would only be keeping the address of a phone.
        if let Some(push) = self.mateu.push() {
            if id == UNREGISTER {
                push.tokens().unregister(token).await?;
            } else if let Some(owner) = owner {
                let known = |name: &str, is: fn(&str) -> bool| Some(text(name)).filter(|t| is(t)).map(String::from);
                let platform = known("platform", |p| matches!(p, "ios" | "android" | "web"));
                let token = PushToken { token: token.into(), platform, device_id: known("deviceId", is_device), ui: known("ui", is_address) };
                push.tokens().register(&owner, token).await?;
                registered = true;
            }
        }
        Ok(Some(self.data("_push", json!({"registered": registered}))))
    }
}

impl Mateu {
    /// To the phones of a user, without the answer waiting for it where that can be. What goes wrong is only logged.
    pub(crate) async fn tell_the_phones(&self, user: &str, message: PushMessage) {
        let Some(push) = self.push().cloned() else { return };
        let (mateu, user) = (self.clone(), user.to_string());
        let sent = async move {
            match errors::caught(push.send(&user, message)).await {
                Ok(result) => result.problems.iter().for_each(|why| mateu.log(&format!("Push: {why}"))),
                Err(why) => mateu.log(&format!("A push could not be sent: {}", why.0)),
            }
        };
        #[cfg(feature = "axum")]
        if let Ok(runtime) = tokio::runtime::Handle::try_current() {
            runtime.spawn(sent);
            return;
        }
        sent.await;
    }

    /// What the shell says of the phones: that it notifies them, and that messages reach them when it is closed.
    pub(crate) fn notifies_phones(&self, declared: bool) -> (Option<Value>, Option<Value>) {
        let on = |yes: bool| yes.then_some(Value::Bool(true));
        (on(declared), on(declared && self.push().is_some()))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn an_address_is_one_of_the_web() {
        assert!(is_address("https://app.example/ui") && is_address("http://10.0.0.1:8080"));
        for text in ["javascript:x", "https://", "http:///x", "https://a b", "ftp://a"] {
            assert!(!is_address(text), "{text}");
        }
        assert!(is_token("ExponentPushToken[x]") && !is_token("a b") && !is_token("") && !is_token("ñ"));
    }
}
