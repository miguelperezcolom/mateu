//! The access keys of a definition: who sees, changes or opens what they are on.

use crate::BuildError;
use crate::context::Identity;
use crate::core::access::holds;
use crate::meta::Gate;
use serde_json::Value;

pub const KEYS: [&str; 4] = ["eyesOnly", "access", "readOnlyUnless", "disabledUnless"];
const LISTS: [&str; 4] = ["roles", "groups", "scopes", "permissions"];

/// The members of a definition with the data of the page: a key in them is a value, not a rule.
pub const DATA: [&str; 9] = ["state", "appState", "parameters", "fixedParams", "defaultParams", "payload", "sample", "body", "headers"];

fn names(value: &Value) -> Option<Vec<String>> {
    match value {
        Value::Null => Some(vec![]),
        Value::String(one) => Some(vec![one.clone()]),
        Value::Array(many) => many.iter().map(|n| n.as_str().map(String::from)).collect(),
        _ => None,
    }
}

/// `{roles: [admin]}`, or the roles alone. `None`: it does not say who.
fn gate(value: &Value) -> Option<Gate> {
    match value {
        Value::Object(lists) => {
            if lists.keys().any(|k| !LISTS.contains(&k.as_str())) {
                return None;
            }
            let of = |name: &str| names(&value[name]);
            Some(Gate { roles: of("roles")?, groups: of("groups")?, scopes: of("scopes")?, permissions: of("permissions")? })
        }
        roles => Some(Gate { roles: names(roles)?, ..Gate::default() }),
    }
}

/// Whether the caller satisfies the key of `node`; one that cannot be understood, nobody does.
pub fn passes(who: Option<&Identity>, node: &Value, key: &str) -> bool {
    node.get(key).is_none_or(|value| gate(value).is_some_and(|g| holds(who, Some(&g))))
}

/// Whether the caller may see a node.
pub fn shows(who: Option<&Identity>, node: &Value) -> bool {
    passes(who, node, "eyesOnly") && passes(who, node, "access")
}

/// Everything a route, a file of them, an interface or an action asks for. There is nothing there to show read-only
/// or disabled, so any of the keys closes it.
pub fn gates_of(node: &Value) -> Vec<Gate> {
    let nobody = || Gate { roles: vec!["\0nobody".into()], ..Gate::default() };
    KEYS.iter().filter_map(|key| node.get(key)).map(|value| gate(value).unwrap_or_else(nobody)).collect()
}

pub fn holds_all(who: Option<&Identity>, gates: &[Gate]) -> bool {
    gates.iter().all(|g| holds(who, Some(g)))
}

/// A key that does not say who is a mistake, and one that would go unnoticed.
pub fn check(file: &str, node: &Value) -> Result<(), BuildError> {
    match node {
        Value::Array(items) => items.iter().try_for_each(|n| check(file, n)),
        Value::Object(members) => members.iter().try_for_each(|(name, value)| {
            if KEYS.contains(&name.as_str()) && gate(value).is_none() {
                return Err(BuildError(format!("{file}: '{name}' takes roles, groups, scopes or permissions: {name}: {{roles: [admin]}}")));
            }
            if DATA.contains(&name.as_str()) { Ok(()) } else { check(file, value) }
        }),
        _ => Ok(()),
    }
}
