//! What holds an action until the user has confirmed who they are, and gives them the proof that they did.

use super::errors;
use super::increment::Increment;
use super::once::{fingerprint, sha};
use super::request::{Exchange, Rq};
use super::seals::Sealer;
use super::state::random_id;
use crate::component::Json;
use crate::context::Identity;
use crate::effect::{ActionError, Forbidden, UserError};
use crate::meta::{StepUp, TypeMeta};
use crate::step_up::{StepUpProvider, seconds_now};
use serde_json::{Value, json};
use std::collections::HashMap;
use std::sync::{Mutex, MutexGuard, PoisonError};

pub const VERIFY: &str = "_step-up-verify";
const TITLE: &str = "Confirm it's you";
const UNAVAILABLE: &str = "This action needs you to confirm your identity, and the app offers no way to do it.";
const EXPIRED: &str = "This confirmation has expired. Try the action again.";
const WRONG: &str = "That did not confirm it's you. Try again.";
const TOO_MANY: &str = "Too many attempts. Wait a few minutes and try again.";
pub const MAX_AGE: i64 = 300;
/// How long the question can be answered, in seconds.
const QUESTION: u64 = 300;
/// So many wrong ones in so many seconds, and no more is asked.
const FAILURES: usize = 5;
const WINDOW: u64 = 300;

/// The question of an action that waits, on its way out as an error.
#[derive(Debug)]
pub struct Unconfirmed(Value);
impl std::fmt::Display for Unconfirmed {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str("the user has to confirm who they are")
    }
}
impl std::error::Error for Unconfirmed {}

impl Unconfirmed {
    /// Nothing of the action has run. The message is for a renderer that cannot ask.
    pub fn answer(self, target: &str) -> Increment {
        let text = "This action needs you to confirm your identity first.";
        Increment::command(json!({"targetComponentId": target, "type": "StepUpRequired", "data": self.0}))
            .and(Increment::message(json!({"variant": "warning", "position": "middle", "title": TITLE, "text": text, "duration": 0})))
    }
}

pub struct StepUps {
    pub providers: Vec<Box<dyn StepUpProvider>>,
    sealer: Sealer,
    clock: fn() -> u64,
    /// The proofs already used, with the second they expire.
    used: Mutex<HashMap<String, u64>>,
    /// The seconds of the attempts of each user that did not confirm.
    failures: Mutex<HashMap<String, Vec<u64>>>,
}

fn locked<T>(what: &Mutex<T>) -> MutexGuard<'_, T> {
    what.lock().unwrap_or_else(PoisonError::into_inner)
}

impl StepUps {
    pub fn new(providers: Vec<Box<dyn StepUpProvider>>, secret: Option<String>) -> Self {
        Self { providers, sealer: Sealer::new(secret), clock: seconds_now, used: Mutex::default(), failures: Mutex::default() }
    }
}

/// What a proof is for, and the ways of confirming this request already has one of.
pub struct Confirmed {
    about: Json,
    methods: Mutex<Vec<String>>,
}

impl Confirmed {
    pub fn new(rq: &Rq) -> Self {
        let view = sha(&json!([rq.server_side_type, rq.route.trim_matches('/'), rq.consumed_route]));
        let about = json!({"view": view, "action": rq.action_id, "payload": fingerprint(rq)});
        Self { about: about.as_object().cloned().unwrap_or_default(), methods: Mutex::default() }
    }
}

fn named(who: Option<&Identity>) -> Option<&Identity> {
    who.filter(|who| !who.name.trim().is_empty())
}

fn number(of: &Json, name: &str) -> u64 {
    of.get(name).and_then(Value::as_u64).unwrap_or_default()
}

/// What an action of a type is under: what its method says comes before what the type says of it.
pub fn policy_of<'t>(owner: &'t TypeMeta, names: &[&str]) -> Option<&'t StepUp> {
    let own = names.iter().find_map(|name| owner.action(name)?.step_up.as_ref());
    own.or_else(|| owner.step_up.as_ref().filter(|all| all.actions.iter().any(|a| names.contains(&&*super::naming::action_id(a)))))
}

impl Exchange<'_> {
    /// To be called just before anything is changed, by every way of changing it, after every other check. `owner` is the
    /// type whose action it is, and `names` all it goes by: what is really done, whatever was asked. First the user
    /// confirms, so that what waits does not take its key.
    pub async fn about_to_run(&self, owner: Option<&TypeMeta>, names: &[&str]) -> Result<(), ActionError> {
        self.ensure_confirmed(owner, names)?;
        self.once.claim().await
    }

    /// The same for what changes nothing.
    pub fn ensure_confirmed(&self, owner: Option<&TypeMeta>, names: &[&str]) -> Result<(), ActionError> {
        owner.and_then(|owner| policy_of(owner, names)).map_or(Ok(()), |policy| self.hold(policy))
    }

    pub fn hold(&self, policy: &StepUp) -> Result<(), ActionError> {
        let steps = self.mateu.step_ups();
        let who = named(self.request.identity.as_ref()).ok_or_else(|| Forbidden("step_up needs a signed-in caller".into()))?;
        let method = policy.method.as_deref().map(str::trim).filter(|m| !m.is_empty());
        let Some(provider) = steps.providers.iter().find(|p| method.is_none_or(|m| p.method() == m)) else {
            let named = method.map(|m| format!(" for '{m}'")).unwrap_or_default();
            self.mateu.log(&format!("An action with step_up was refused: there is no StepUpProvider{named}"));
            return Err(UserError::titled(TITLE, UNAVAILABLE).into());
        };
        let mut methods = locked(&self.confirmed.methods);
        if methods.iter().any(|m| m == provider.method()) {
            return Ok(());
        }
        let caller = crate::http::digest_of(Some(who));
        if self.request.step_up_proof.as_deref().is_some_and(|proof| self.uses(proof.trim(), &caller, provider.method())) {
            methods.push(provider.method().into());
            return Ok(());
        }
        let mut question = self.confirmed.about.clone();
        question.insert("method".into(), provider.method().into());
        question.insert("maxAge".into(), policy.max_age_seconds.filter(|s| *s > 0).unwrap_or(MAX_AGE).into());
        question.insert("until".into(), ((steps.clock)() + QUESTION).into());
        Err(Unconfirmed(json!({
            "challenge": steps.sealer.seal(&["step-up", "question", &caller], &question), "method": provider.method(),
            "input": provider.input().wire(), "prompt": provider.prompt(who), "actionId": self.confirmed.about["action"],
        }))
        .into())
    }

    fn uses(&self, proof: &str, caller: &str, method: &str) -> bool {
        let steps = self.mateu.step_ups();
        let Some(proof) = steps.sealer.open(&["step-up", "proof", caller], proof) else { return false };
        let (now, until) = ((steps.clock)(), number(&proof, "until"));
        if until < now || proof.get("method").is_none_or(|m| m != method) || self.confirmed.about.iter().any(|(name, value)| proof.get(name) != Some(value)) {
            return false;
        }
        let mut used = locked(&steps.used);
        used.retain(|_, until| *until >= now);
        proof.get("id").and_then(Value::as_str).is_some_and(|id| used.insert(id.into(), until).is_none())
    }

    /// What the user wrote to confirm: with it right, the proof the renderer sends the action again with.
    pub async fn verified(&self) -> Result<Increment, ActionError> {
        let who = named(self.request.identity.as_ref()).ok_or_else(|| Forbidden("the caller is not signed in".into()))?;
        let answer = match self.proof(who).await? {
            Ok(proof) => json!({"proof": proof}),
            Err(why) => json!({"error": why}),
        };
        Ok(self.data("_stepUp", answer))
    }

    async fn proof(&self, who: &Identity) -> Result<Result<String, &'static str>, ActionError> {
        let (steps, caller) = (self.mateu.step_ups(), crate::http::digest_of(Some(who)));
        let now = (steps.clock)();
        let said = |name: &str| self.rq.parameter(name).unwrap_or_default();
        let question = steps.sealer.open(&["step-up", "question", &caller], said("challenge")).filter(|q| number(q, "until") >= now);
        let Some(question) = question else { return Ok(Err(EXPIRED)) };
        {
            // It counts before it is looked at: many at the same time are as many attempts.
            let mut failures = locked(&steps.failures);
            failures.retain(|_, times| {
                times.retain(|t| *t + WINDOW >= now);
                !times.is_empty()
            });
            let own = failures.entry(caller.clone()).or_default();
            if own.len() >= FAILURES {
                return Ok(Err(TOO_MANY));
            }
            own.push(now);
        }
        let response = said("response");
        let provider = steps.providers.iter().find(|p| question.get("method").is_some_and(|m| m == p.method()));
        let confirmed = match provider.filter(|_| !response.is_empty() && response.len() <= 1024) {
            Some(provider) => errors::caught(provider.verify(response, who)).await?,
            None => false,
        };
        if !confirmed {
            return Ok(Err(WRONG));
        }
        if let Some(own) = locked(&steps.failures).get_mut(&caller)
            && let Some(at) = own.iter().position(|t| *t == now)
        {
            own.remove(at);
        }
        let mut proof = question;
        proof.insert("until".into(), (now + number(&proof, "maxAge").max(1)).into());
        proof.insert("id".into(), random_id().into());
        Ok(Ok(steps.sealer.seal(&["step-up", "proof", &caller], &proof)))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{Mateu, Pending, RequestContext};
    use std::sync::Arc;
    use std::sync::atomic::{AtomicU64, Ordering::Relaxed};

    static NOW: AtomicU64 = AtomicU64::new(1000);

    struct Yes;
    impl StepUpProvider for Yes {
        fn method(&self) -> &str {
            "yes"
        }
        fn verify<'a>(&'a self, response: &'a str, _: &'a Identity) -> Pending<'a, bool> {
            Box::pin(async move { Ok(response == "yes") })
        }
    }

    #[tokio::test]
    async fn neither_the_question_nor_the_proof_last_for_ever() {
        let mut mateu = Mateu::new().step_up_provider(Yes).log(|_| {}).build().unwrap();
        Arc::get_mut(&mut mateu.0).unwrap().step_ups.clock = || NOW.load(Relaxed);
        let ana = |proof: Option<String>| RequestContext { identity: Some(Identity::named("ana")), step_up_proof: proof, ..RequestContext::default() };
        let policy = StepUp { max_age_seconds: Some(60), ..StepUp::default() };
        let rq = Rq::read(&json!({"route": "/x", "actionId": "pay"}));
        let hold = |request: &RequestContext| {
            let (once, confirmed) = (super::super::once::Once::new(mateu.0.keys.as_ref(), &rq, request), Confirmed::new(&rq));
            let exchange = Exchange {
                mateu: &mateu,
                request,
                rq: &rq,
                kept: &super::super::access::NOTHING,
                once: &once,
                confirmed: &confirmed,
                followed: &Default::default(),
            };
            exchange.hold(&policy).err().map(|why| why.0.downcast::<Unconfirmed>().unwrap().0["challenge"].as_str().unwrap().to_string())
        };
        let asked = async |challenge: &str| {
            let body = json!({"actionId": VERIFY, "parameters": {"challenge": challenge, "response": "yes"}});
            mateu.answer(&body, &ana(None)).await.unwrap()["fragments"][0]["data"]["_stepUp"].clone()
        };
        let question = hold(&ana(None)).unwrap();
        let proof = asked(&question).await["proof"].as_str().map(String::from);
        NOW.fetch_add(61, Relaxed);
        assert!(hold(&ana(proof)).is_some());
        let proof = asked(&question).await["proof"].as_str().map(String::from);
        NOW.fetch_add(60, Relaxed);
        assert!(hold(&ana(proof)).is_none());
        NOW.fetch_add(300, Relaxed);
        assert_eq!(asked(&question).await["error"], EXPIRED);
    }
}
