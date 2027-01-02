//! The request being answered: who asks, from where. It is passed, never global.

/// The caller, as the host's authentication says. Mateu reads no tokens and trusts no header by itself.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Identity {
    pub name: String,
    pub roles: Vec<String>,
    pub groups: Vec<String>,
    pub scopes: Vec<String>,
    pub permissions: Vec<String>,
}

impl Identity {
    pub fn named(name: impl Into<String>) -> Self {
        Self { name: name.into(), ..Self::default() }
    }
    pub fn roles(mut self, roles: impl IntoIterator<Item = impl Into<String>>) -> Self {
        self.roles = roles.into_iter().map(Into::into).collect();
        self
    }
    pub fn groups(mut self, groups: impl IntoIterator<Item = impl Into<String>>) -> Self {
        self.groups = groups.into_iter().map(Into::into).collect();
        self
    }
    pub fn scopes(mut self, scopes: impl IntoIterator<Item = impl Into<String>>) -> Self {
        self.scopes = scopes.into_iter().map(Into::into).collect();
        self
    }
    pub fn permissions(mut self, permissions: impl IntoIterator<Item = impl Into<String>>) -> Self {
        self.permissions = permissions.into_iter().map(Into::into).collect();
        self
    }
}

#[derive(Debug, Clone, Default)]
pub struct RequestContext {
    /// The path of the page asked for, with no slashes around it and no query: `pl/Coast/Aug`.
    pub route: String,
    /// The parameters after the `?` of the address. They fill the fields of the page with their names.
    pub query: std::collections::BTreeMap<String, String>,
    /// The action being run; empty when a page is being loaded.
    pub action_id: String,
    /// What the application keeps in the browser: the values of the `#[app_context]` selectors, by their name.
    pub app_state: serde_json::Map<String, serde_json::Value>,
    pub identity: Option<Identity>,
    pub locale: Option<String>,
    /// The path the UI is mounted at, with no trailing slash.
    pub base_url: String,
    pub correlation_id: String,
    /// The `Idempotency-Key` of the request: a change sent again with the same one is not made again.
    pub idempotency_key: Option<String>,
    /// The session of the browser (`X-Session-Id`): it says no more than that it is the same one.
    pub session_id: Option<String>,
    /// The proof that the user has confirmed who they are, for one action (`X-Mateu-Step-Up`).
    pub step_up_proof: Option<String>,
    /// Where it comes from. It only tells apart those who have no name, for the limits on each.
    pub client_address: Option<String>,
}

impl RequestContext {
    /// Whether a page is being loaded, and not one of its actions run: `Page::opened` runs for both.
    pub fn is_load(&self) -> bool {
        self.action_id.is_empty()
    }
}
