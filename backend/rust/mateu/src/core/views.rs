//! The saved views of the caller, as a list asks for them.

use super::request::{Answer, Exchange};
use crate::component::Json;
use crate::effect::{ActionError, Forbidden, UserError};
use crate::saved_views::SavedView;
use serde_json::Value;

const ACTIONS: &str = "_saved-views-";
const OF_A_LIST: usize = 50;
const LONGEST_NAME: usize = 100;
const LONGEST_SCOPE: usize = 512;
const LONGEST_KEY: usize = 200;
const LONGEST_TEXT: usize = 2000;
const MOST_VALUES: usize = 100;
const LONGEST_LIST: usize = 200;

fn refused(why: &str) -> ActionError {
    UserError::new(why).into()
}

fn name(said: Option<&Value>) -> Result<String, ActionError> {
    let name = said.and_then(Value::as_str).unwrap_or_default().trim();
    if name.is_empty() {
        return Err(refused("Give the view a name."));
    }
    if name.chars().count() > LONGEST_NAME || name.contains(char::is_control) {
        return Err(refused("That name is too long."));
    }
    Ok(name.into())
}

/// A text, a number, a yes or no, or several of them: nothing with parts of its own, and nothing huge.
fn value(said: &Value, inside: bool) -> Result<Option<Value>, ActionError> {
    Ok(match said {
        Value::Null => None,
        Value::Bool(_) | Value::Number(_) => Some(said.clone()),
        Value::String(text) if text.chars().count() <= LONGEST_TEXT => Some(said.clone()).filter(|_| !text.is_empty()),
        Value::Array(all) if !inside && all.len() <= LONGEST_LIST => {
            let kept: Vec<Value> = all.iter().filter_map(|v| value(v, true).transpose()).collect::<Result<_, _>>()?;
            (!kept.is_empty()).then(|| kept.into())
        }
        _ => return Err(refused("That view cannot be saved.")),
    })
}

fn values(said: Option<&Value>) -> Result<Json, ActionError> {
    let said = said.and_then(Value::as_object).filter(|s| s.len() <= MOST_VALUES);
    let said = said.filter(|s| s.keys().all(|key| !key.trim().is_empty() && key.chars().count() <= LONGEST_KEY));
    let mut out = Json::new();
    for (key, one) in said.ok_or_else(|| refused("That view cannot be saved."))? {
        out.extend(value(one, false)?.map(|one| (key.clone(), one)));
    }
    if out.is_empty() { Err(refused("Apply some filters first.")) } else { Ok(out) }
}

impl Exchange<'_> {
    /// What a list asks of the views its user keeps.
    pub async fn saved_views(&self) -> Answer {
        let Some(asked) = self.rq.action_id.strip_prefix(ACTIONS) else { return Ok(None) };
        let store = self.mateu.saved_views();
        let Some((store, owner)) = store.zip(self.user()) else {
            return Err(Forbidden(format!("{ACTIONS}{}: views are not kept here for the caller", asked.chars().take(120).collect::<String>())).into());
        };
        let said = |name: &str| self.rq.parameters.get(name).filter(|v| !v.is_null());
        let scope = said("scope").and_then(Value::as_str).filter(|s| !s.trim().is_empty() && s.chars().count() <= LONGEST_SCOPE);
        let scope = scope.ok_or_else(|| refused("Which listing?"))?;
        let gone = || refused("That view no longer exists.");
        match asked {
            "list" => {}
            "save" => {
                let view = SavedView { name: name(said("name"))?, values: values(said("values"))?, preferred: said("isDefault") == Some(&Value::Bool(true)) };
                let there = store.list(owner, scope).await?;
                if there.len() >= OF_A_LIST && there.iter().all(|v| v.name != view.name) {
                    return Err(refused("This listing has too many saved views. Delete some first."));
                }
                self.about_to_run(None, &[]).await?;
                store.save(owner, scope, view).await?;
            }
            "delete" => {
                let name = name(said("name"))?;
                self.about_to_run(None, &[]).await?;
                store.delete(owner, scope, &name).await?;
            }
            "rename" => {
                let (name, new_name) = (name(said("name"))?, name(said("newName"))?);
                // Sent again, the first one is no longer there.
                self.about_to_run(None, &[]).await?;
                let there = store.list(owner, scope).await?;
                let view = there.iter().find(|v| v.name == name).ok_or_else(gone)?.clone();
                if name != new_name {
                    if there.iter().any(|v| v.name == new_name) {
                        return Err(refused("A view with that name already exists."));
                    }
                    // First the new one: what fails half-way loses nothing.
                    store.save(owner, scope, SavedView { name: new_name, ..view }).await?;
                    store.delete(owner, scope, &name).await?;
                }
            }
            "default" => {
                let name = said("name").filter(|v| *v != "").map(|v| name(Some(v))).transpose()?;
                if let Some(name) = &name
                    && store.list(owner, scope).await?.iter().all(|v| v.name != *name)
                {
                    return Err(gone());
                }
                self.about_to_run(None, &[]).await?;
                store.prefer(owner, scope, name.as_deref()).await?;
            }
            _ => return Err(Forbidden("no such action on the saved views".into()).into()),
        }
        let kept = store.list(owner, scope).await?;
        Ok(Some(self.data("_savedViews", kept.iter().map(SavedView::wire).collect())))
    }
}
