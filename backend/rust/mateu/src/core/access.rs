//! Who may see and change what. Every check of the core goes through here.

use crate::component::Json;
use crate::context::Identity;
use crate::definitions::Authored;
use crate::effect::Forbidden;
use crate::meta::{ActionMeta, FieldMeta, Gate, TypeMeta};

/// What the definitions drawn over the screens in code keep from whoever asks.
#[derive(Default)]
pub struct Kept {
    /// The pages that are not for them.
    pub pages: Vec<&'static TypeMeta>,
    pub hidden: Vec<&'static FieldMeta>,
    /// What they cannot change, seen or not.
    pub locked: Vec<&'static FieldMeta>,
    pub actions: Vec<&'static ActionMeta>,
    /// The definition the page of the route is drawn by.
    pub layout: Option<Authored>,
}

pub static NOTHING: Kept = Kept { pages: vec![], hidden: vec![], locked: vec![], actions: vec![], layout: None };

/// Who asks, with what is kept from them.
#[derive(Clone, Copy)]
pub struct Who<'a> {
    pub identity: Option<&'a Identity>,
    pub kept: &'a Kept,
}

fn among<T>(those: &[&T], one: &T) -> bool {
    those.iter().any(|other| std::ptr::eq(*other, one))
}

/// At least one of the names of EACH list the gate declares. A gate with no names lets everybody pass.
pub fn holds(identity: Option<&Identity>, gate: Option<&Gate>) -> bool {
    let Some(gate) = gate else { return true };
    let wanted = [&gate.roles, &gate.groups, &gate.scopes, &gate.permissions];
    if wanted.iter().all(|w| w.is_empty()) {
        return true;
    }
    let Some(who) = identity else { return false };
    let held = [&who.roles, &who.groups, &who.scopes, &who.permissions];
    wanted.iter().zip(held).all(|(wanted, held)| wanted.is_empty() || wanted.iter().any(|w| held.contains(w)))
}

pub fn may_read(who: Who, field: &FieldMeta) -> bool {
    holds(who.identity, field.eyes_only.as_ref()) && !among(&who.kept.hidden, field)
}

/// Whether an action is shown to the caller.
pub fn may_see(who: Who, action: &ActionMeta) -> bool {
    holds(who.identity, action.eyes_only.as_ref())
}

/// Whether an action they see is one they can run.
pub fn may_run(who: Who, action: &ActionMeta) -> bool {
    holds(who.identity, action.disabled_unless.as_ref()) && !among(&who.kept.actions, action)
}

pub fn may_open(who: Who, page: &TypeMeta) -> bool {
    holds(who.identity, page.eyes_only.as_ref()) && !among(&who.kept.pages, page)
}

/// Neither its gates nor its type's keep the caller from changing it.
pub fn left_open(who: Who, owner: &TypeMeta, field: &FieldMeta) -> bool {
    holds(who.identity, field.read_only_unless.as_ref()) && holds(who.identity, owner.read_only_unless.as_ref()) && !among(&who.kept.locked, field)
}

/// What an action shows is what it takes: one that is not offered to the caller cannot be run by them.
pub fn ensure_may_run(who: Who, action: &ActionMeta) -> Result<(), Forbidden> {
    if may_see(who, action) && may_run(who, action) { Ok(()) } else { Err(Forbidden(format!("action '{}' denied", action.id))) }
}

pub fn ensure_may_open(who: Who, page: &TypeMeta) -> Result<(), Forbidden> {
    if may_open(who, page) { Ok(()) } else { Err(Forbidden(format!("view {} is not for the caller", page.name))) }
}

/// `state` without what the caller may not read.
pub fn readable(who: Who, page: &TypeMeta, mut state: Json) -> Json {
    for field in page.fields.iter().filter(|f| !may_read(who, f)) {
        state.remove(field.id);
    }
    state
}

/// Dot segments and backslashes: another reader of the same route could see another one in it.
pub fn has_unsafe_segments(route: &str) -> bool {
    let path = route.split('?').next().unwrap_or_default().to_lowercase();
    let decoded = path.replace("%2e", ".").replace("%2f", "/").replace("%5c", "\\").replace("%00", "\0");
    decoded.contains(['\\', '\0']) || decoded.split('/').any(|s| s == "." || s == "..")
}

#[cfg(test)]
mod tests {
    use super::*;

    fn gate(roles: &[&str], scopes: &[&str]) -> Gate {
        let list = |names: &[&str]| names.iter().map(|n| n.to_string()).collect();
        Gate { roles: list(roles), scopes: list(scopes), ..Gate::default() }
    }

    #[test]
    fn one_name_of_each_list() {
        let ada = Identity::named("ada").roles(["hr", "staff"]).scopes(["read"]);
        assert!(holds(None, None));
        assert!(holds(None, Some(&Gate::default())));
        assert!(!holds(None, Some(&gate(&["hr"], &[]))));
        assert!(holds(Some(&ada), Some(&gate(&["admin", "hr"], &[]))));
        assert!(holds(Some(&ada), Some(&gate(&["hr"], &["read"]))));
        assert!(!holds(Some(&ada), Some(&gate(&["hr"], &["write"]))));
    }

    #[test]
    fn routes_that_climb_are_refused() {
        for route in ["/a/../b", "/a/%2E%2e/b", "/a\\b", "a/%5C", "/a%2f..%2fb", "/a/%00"] {
            assert!(has_unsafe_segments(route), "{route}");
        }
        for route in ["", "/a/b", "/a..b/c", "/a?x=../b"] {
            assert!(!has_unsafe_segments(route), "{route}");
        }
    }
}
