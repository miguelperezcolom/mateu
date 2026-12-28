//! Who may see and change what. Every check of the core goes through here.

use crate::component::Json;
use crate::context::Identity;
use crate::effect::Forbidden;
use crate::meta::{ActionMeta, FieldMeta, Gate, TypeMeta};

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

pub fn may_read(identity: Option<&Identity>, field: &FieldMeta) -> bool {
    holds(identity, field.eyes_only.as_ref())
}

/// Neither its gates nor its type's keep the caller from changing it.
pub fn left_open(identity: Option<&Identity>, owner: &TypeMeta, field: &FieldMeta) -> bool {
    holds(identity, field.read_only_unless.as_ref()) && holds(identity, owner.read_only_unless.as_ref())
}

/// What an action shows is what it takes: one that is not offered to the caller cannot be run by them.
pub fn ensure_may_run(identity: Option<&Identity>, action: &ActionMeta) -> Result<(), Forbidden> {
    if holds(identity, action.eyes_only.as_ref()) && holds(identity, action.disabled_unless.as_ref()) {
        Ok(())
    } else {
        Err(Forbidden(format!("action '{}' denied", action.id)))
    }
}

pub fn ensure_may_open(identity: Option<&Identity>, page: &TypeMeta) -> Result<(), Forbidden> {
    if holds(identity, page.eyes_only.as_ref()) { Ok(()) } else { Err(Forbidden(format!("view {} denied by its eyes_only", page.name))) }
}

/// `state` without what the caller may not read.
pub fn readable(identity: Option<&Identity>, page: &TypeMeta, mut state: Json) -> Json {
    for field in page.fields.iter().filter(|f| !may_read(identity, f)) {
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
