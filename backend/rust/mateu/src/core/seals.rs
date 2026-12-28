//! Values the browser carries for the server and cannot change: signed, for one caller and one purpose.

use crate::component::Json;
use base64::Engine;
use base64::engine::general_purpose::URL_SAFE_NO_PAD as BASE64;
use hmac::{Hmac, Mac};
use serde_json::{Value, json};
use sha2::Sha256;

pub struct Sealer {
    secret: Vec<u8>,
}

impl std::fmt::Debug for Sealer {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str("Sealer")
    }
}

impl Sealer {
    /// With no secret, one of this process: with several instances behind a balancer they must share one.
    pub fn new(secret: Option<String>) -> Self {
        let secret = secret.filter(|s| !s.trim().is_empty()).map_or_else(random_secret, String::into_bytes);
        Self { secret }
    }

    fn signature(&self, payload: &str) -> Option<Hmac<Sha256>> {
        let mut mac = Hmac::<Sha256>::new_from_slice(&self.secret).ok()?;
        mac.update(payload.as_bytes());
        Some(mac)
    }

    /// `about` says what the seal is good for (the purpose, the page, the caller): it opens only with the same.
    pub fn seal(&self, about: &[&str], values: &Json) -> String {
        let payload = BASE64.encode(json!([about, values]).to_string());
        let signature = self.signature(&payload).map(|m| BASE64.encode(m.finalize().into_bytes())).unwrap_or_default();
        format!("{payload}.{signature}")
    }

    pub fn open(&self, about: &[&str], seal: &str) -> Option<Json> {
        let (payload, signature) = seal.split_once('.')?;
        self.signature(payload)?.verify_slice(&BASE64.decode(signature).ok()?).ok()?;
        match serde_json::from_slice(&BASE64.decode(payload).ok()?).ok()? {
            Value::Array(parts) => match &parts[..] {
                [sealed_about, Value::Object(values)] if *sealed_about == json!(about) => Some(values.clone()),
                _ => None,
            },
            _ => None,
        }
    }
}

fn random_secret() -> Vec<u8> {
    let mut bytes = vec![0; 32];
    // With no randomness there is no secret, and a guessable one would let anybody sign: better not to start.
    getrandom::fill(&mut bytes).expect("the system gives no random bytes");
    bytes
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_seal_opens_only_for_what_it_was_made() {
        let sealer = Sealer::new(None);
        let values = json!({"total": 12}).as_object().unwrap().clone();
        let seal = sealer.seal(&["page", "Invoice", "ada"], &values);
        assert_eq!(sealer.open(&["page", "Invoice", "ada"], &seal), Some(values.clone()));
        assert_eq!(sealer.open(&["page", "Invoice", "bob"], &seal), None);
        assert_eq!(Sealer::new(None).open(&["page", "Invoice", "ada"], &seal), None);
        let forged = BASE64.encode(json!([["page", "Invoice", "ada"], {"total": 1}]).to_string());
        assert_eq!(sealer.open(&["page", "Invoice", "ada"], &format!("{forged}.{}", seal.split_once('.').unwrap().1)), None);
        for junk in ["", ".", "a.b", "é.é"] {
            assert_eq!(sealer.open(&["page", "Invoice", "ada"], junk), None);
        }
    }
}
