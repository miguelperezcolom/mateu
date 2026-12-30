//! Actions that ask the user to confirm who they are, right before they run.
//!
//! `#[step_up]` on a method, or `step_up(actions = ["save", "delete"])` on the type whose actions they are. The action
//! waits until the request brings a proof of this server: of this user, for this action with these values, and used once.
//! How the user confirms is a [`StepUpProvider`]: [`Totp`] takes the code of an authenticator app.

use crate::context::Identity;
use crate::effect::{ActionError, Pending};
use hmac::{Hmac, Mac};
use sha1::Sha1;
use std::collections::HashMap;
use std::sync::{Mutex, PoisonError};
use std::time::{SystemTime, UNIX_EPOCH};

/// The field the user writes in.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum StepUpInput {
    /// Six digits.
    #[default]
    Code,
    Password,
    Text,
}

impl StepUpInput {
    pub(crate) fn wire(self) -> &'static str {
        match self {
            Self::Code => "code",
            Self::Password => "password",
            Self::Text => "text",
        }
    }
}

/// A way for the user to confirm who they are. Mateu makes and checks the question and the proof.
pub trait StepUpProvider: Send + Sync {
    /// The name `step_up(method = "…")` calls it by.
    fn method(&self) -> &str;
    fn input(&self) -> StepUpInput {
        StepUpInput::Code
    }
    /// The text over the field; `None` is the renderer's own.
    fn prompt(&self, _caller: &Identity) -> Option<String> {
        None
    }
    /// Whether what the user wrote confirms it. After five that do not, Mateu asks no more for five minutes.
    fn verify<'a>(&'a self, response: &'a str, caller: &'a Identity) -> Pending<'a, bool>;
}

/// The secret each user shares with their authenticator app, in Base32. `None`: they have none, and cannot confirm.
pub trait TotpSecrets: Send + Sync {
    fn secret_of<'a>(&'a self, caller: &'a Identity) -> Pending<'a, Option<String>>;
}

/// The codes of an authenticator app (RFC 6238: SHA-1, six digits, thirty seconds). Each one counts once.
pub struct Totp {
    secrets: Box<dyn TotpSecrets>,
    /// The step of the last code each user confirmed with.
    last: Mutex<HashMap<String, u64>>,
}

const STEP: u64 = 30;

impl Totp {
    pub fn new(secrets: impl TotpSecrets + 'static) -> Self {
        Self { secrets: Box::new(secrets), last: Mutex::default() }
    }

    /// The code of `secret` at a time in seconds. `None`: the secret is not Base32.
    pub fn code(secret: &str, seconds: u64) -> Option<String> {
        code_at(&base32(secret)?, seconds / STEP)
    }

    fn confirms(&self, secret: &str, typed: &str, caller: &str, seconds: u64) -> bool {
        let typed: String = typed.chars().filter(|c| !c.is_whitespace()).collect();
        let Some(key) = base32(secret) else { return false };
        let now = seconds / STEP;
        // The clock of a phone is not this one.
        let matching = (now.saturating_sub(1)..=now + 1).find(|step| code_at(&key, *step).is_some_and(|code| same(&code, &typed)));
        let Some(step) = matching else { return false };
        let mut last = self.last.lock().unwrap_or_else(PoisonError::into_inner);
        if last.get(caller).is_some_and(|used| *used >= step) {
            return false;
        }
        // Older than any code that still counts.
        last.retain(|_, used| *used + 1 >= now);
        last.insert(caller.into(), step);
        true
    }
}

impl StepUpProvider for Totp {
    fn method(&self) -> &str {
        "totp"
    }
    fn verify<'a>(&'a self, response: &'a str, caller: &'a Identity) -> Pending<'a, bool> {
        Box::pin(async move {
            let secret = self.secrets.secret_of(caller).await?;
            Ok::<_, ActionError>(secret.is_some_and(|secret| self.confirms(&secret, response, &caller.name, seconds_now())))
        })
    }
}

pub(crate) fn seconds_now() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |t| t.as_secs())
}

/// Takes the same time whatever differs.
fn same(a: &str, b: &str) -> bool {
    a.len() == b.len() && a.bytes().zip(b.bytes()).fold(0, |all, (x, y)| all | (x ^ y)) == 0
}

fn code_at(key: &[u8], step: u64) -> Option<String> {
    let mut mac = Hmac::<Sha1>::new_from_slice(key).ok()?;
    mac.update(&step.to_be_bytes());
    let digest = mac.finalize().into_bytes();
    let at = usize::from(digest.last()? & 0x0f);
    let four: [u8; 4] = digest.get(at..at + 4)?.try_into().ok()?;
    Some(format!("{:06}", (u32::from_be_bytes(four) & 0x7fff_ffff) % 1_000_000))
}

fn base32(text: &str) -> Option<Vec<u8>> {
    let (mut held, mut bits, mut out) = (0u32, 0, vec![]);
    for c in text.bytes().filter(|c| !c.is_ascii_whitespace() && !matches!(c, b'=' | b'-')) {
        let value = match c.to_ascii_uppercase() {
            c @ b'A'..=b'Z' => c - b'A',
            c @ b'2'..=b'7' => c - b'2' + 26,
            _ => return None,
        };
        held = (held << 5 | u32::from(value)) & 0xfff;
        bits += 5;
        if bits >= 8 {
            bits -= 8;
            out.push((held >> bits & 0xff) as u8);
        }
    }
    (!out.is_empty()).then_some(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    struct None_;
    impl TotpSecrets for None_ {
        fn secret_of<'a>(&'a self, _: &'a Identity) -> Pending<'a, Option<String>> {
            Box::pin(async { Ok(None) })
        }
    }

    #[test]
    fn the_codes_are_the_ones_of_the_standard() {
        // RFC 6238, appendix B: the secret is "12345678901234567890".
        let secret = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";
        for (at, code) in [(59, "287082"), (1_111_111_109, "081804"), (1_234_567_890, "005924"), (20_000_000_000, "353130")] {
            assert_eq!(Totp::code(secret, at).as_deref(), Some(code));
        }
        assert_eq!((Totp::code("not base32!", 0), Totp::code("", 0)), (None, None));
    }

    #[test]
    fn a_code_counts_once_and_not_for_long() {
        let (totp, secret, at) = (Totp::new(None_), "JBSWY3DPEHPK3PXP", 1_000_000);
        let code = |at| Totp::code(secret, at).unwrap();
        assert!(!totp.confirms(secret, &code(at - 90), "ana", at) && !totp.confirms(secret, "", "ana", at));
        assert!(totp.confirms(secret, &code(at - 30), "ana", at));
        assert!(!totp.confirms(secret, &code(at - 30), "ana", at));
        assert!(totp.confirms(secret, &code(at), "ana", at) && totp.confirms(secret, &code(at), "luis", at));
    }
}
