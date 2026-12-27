//! The protocol over HTTP, with no server: what comes in is a method, a path, headers and bytes.

mod security;

pub use security::SecurityHeaders;

use crate::Mateu;
use crate::context::{Identity, RequestContext};
use crate::effect::Forbidden;
use serde_json::{Value, json};
use sha2::{Digest, Sha256};

pub const CORRELATION: &str = "X-Mateu-Correlation-Id";
pub const BUILD: &str = "X-Mateu-Build";
pub const RENDERER: &str = "X-Mateu-Renderer";
/// The largest body that is read.
pub const MAX_BODY: usize = 10 * 1024 * 1024;

const JSON: &str = "application/json";
const API: &str = "/mateu/v3/";

/// How the pages are served.
#[derive(Debug, Clone, Default)]
pub struct HttpOptions {
    /// Where the application is mounted: `/admin`.
    pub base_url: String,
    /// The other origins whose pages may call this server. None, unless said here or in `MATEU_CORS_ALLOWED_ORIGINS`.
    pub cors_origins: Option<Vec<String>>,
    pub security_headers: Option<SecurityHeaders>,
    /// What tells one deployment from another (`MATEU_BUILD_ID`); by default, a digest of the screens.
    pub build_id: Option<String>,
}

#[derive(Debug, Clone, Default)]
pub struct Request {
    pub method: String,
    /// With its query.
    pub path: String,
    pub headers: Vec<(String, String)>,
    pub body: Vec<u8>,
    /// Who the host says it is.
    pub identity: Option<Identity>,
}

impl Request {
    fn header(&self, name: &str) -> Option<&str> {
        self.headers.iter().find(|(n, _)| n.eq_ignore_ascii_case(name)).map(|(_, v)| v.as_str())
    }
}

#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Response {
    pub status: u16,
    pub headers: Vec<(String, String)>,
    pub body: String,
}

impl Response {
    fn new(status: u16) -> Self {
        Self { status, ..Self::default() }
    }
    fn with(mut self, name: &str, value: impl Into<String>) -> Self {
        self.headers.push((name.into(), value.into()));
        self
    }
    fn body(mut self, content_type: &str, body: String) -> Self {
        self.body = body;
        self.with("Content-Type", content_type)
    }
}

/// A value a header can carry back: what the caller sent is not trusted to be one.
fn clean(value: Option<&str>) -> Option<String> {
    let clean: String = value?.chars().filter(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | '-')).take(64).collect();
    (!clean.is_empty()).then_some(clean)
}

fn is_json(content_type: Option<&str>) -> bool {
    let media = content_type.unwrap_or_default().split(';').next().unwrap_or_default().trim().to_lowercase();
    media == JSON || (media.starts_with("application/") && media.ends_with("+json"))
}

/// The first language the browser asks for.
fn language(header: Option<&str>) -> Option<String> {
    let first = header?.split([',', ';']).next()?.trim();
    (!first.is_empty() && first != "*").then(|| first.into())
}

fn digest(mateu: &Mateu) -> String {
    let mut sha = Sha256::new();
    sha.update(env!("CARGO_PKG_VERSION"));
    for page in mateu.registry().pages() {
        sha.update(format!("{page:?}").replace("0x", ""));
    }
    for (name, page) in mateu.definitions().specs.pages() {
        sha.update(format!("{name}{}", page.file));
    }
    sha.finalize().iter().take(8).map(|b| format!("{b:02x}")).collect()
}

/// The pages of a `Mateu` over HTTP.
#[derive(Debug, Clone)]
pub struct Http {
    mateu: Mateu,
    base_url: String,
    build_id: String,
    cors_origins: Vec<String>,
    security: Vec<(String, String)>,
}

impl Http {
    pub fn new(mateu: Mateu) -> Self {
        let options = mateu.http_options().clone();
        let env = |name: &str| std::env::var(name).ok();
        let mount = options.base_url.trim_matches('/');
        let origins = || env("MATEU_CORS_ALLOWED_ORIGINS").unwrap_or_default().split(',').map(|o| o.trim().to_string()).filter(|o| !o.is_empty()).collect();
        Self {
            base_url: if mount.is_empty() { String::new() } else { format!("/{mount}") },
            build_id: clean(options.build_id.as_deref()).or_else(|| clean(env("MATEU_BUILD_ID").as_deref())).unwrap_or_else(|| digest(&mateu)),
            cors_origins: options.cors_origins.unwrap_or_else(origins),
            security: options.security_headers.unwrap_or_else(SecurityHeaders::from_env).headers(),
            mateu,
        }
    }

    pub async fn answer(&self, request: Request) -> Response {
        let path = request.path.split('?').next().unwrap_or_default();
        let rest = path.strip_prefix(&self.base_url).and_then(|p| p.strip_prefix(API)).or_else(|| path.strip_prefix(API));
        let kind = rest.and_then(|r| r.split('/').next()).filter(|k| *k == "sync" || *k == "sse");
        let mut response = match (kind, request.method.as_str()) {
            (None, _) => Response::new(404),
            (Some(_), "OPTIONS") => self.preflight(&request),
            (Some(kind), "POST") => self.sync(&request, kind == "sse").await,
            (Some(_), _) => Response::new(405).with("Allow", "POST"),
        };
        if rest.is_some() {
            response = response.with(BUILD, &self.build_id);
            self.allow_origin(&request, &mut response);
        }
        for (name, value) in &self.security {
            if !response.headers.iter().any(|(n, _)| n.eq_ignore_ascii_case(name)) {
                response.headers.push((name.clone(), value.clone()));
            }
        }
        response
    }

    async fn sync(&self, request: &Request, streamed: bool) -> Response {
        if !is_json(request.header("content-type")) {
            return Response::new(415).body("text/plain; charset=utf-8", "Mateu endpoints accept only application/json bodies".into());
        }
        let correlation_id = clean(request.header(CORRELATION)).unwrap_or_else(|| crate::core::state::random_id()[..12].into());
        let context = RequestContext {
            identity: request.identity.clone(),
            locale: language(request.header("accept-language")),
            base_url: self.base_url.clone(),
            correlation_id: correlation_id.clone(),
        };
        let body = if request.body.trim_ascii().is_empty() { b"{}" } else { &request.body[..] };
        let answer = match serde_json::from_slice::<Value>(body) {
            Ok(body) => self.mateu.answer(&body, &context).await,
            Err(why) => Ok(self.mateu.error(why.into(), "", &correlation_id)),
        };
        let response = match answer {
            Ok(answer) if streamed => Response::new(200)
                .with("Cache-Control", "no-cache, no-transform")
                .with("X-Accel-Buffering", "no")
                .body("text/event-stream", format!("data: {answer}\n\n")),
            Ok(answer) => Response::new(200).body(JSON, answer.to_string()),
            Err(Forbidden(_)) => {
                let message = json!({"variant": "error", "position": "middle", "title": "", "text": "Forbidden", "duration": 0});
                Response::new(403).body(JSON, json!({"messages": [message]}).to_string())
            }
        };
        response.with(CORRELATION, correlation_id)
    }

    fn origin<'r>(&self, request: &'r Request) -> Option<&'r str> {
        request.header("origin").filter(|o| self.cors_origins.iter().any(|allowed| allowed == "*" || allowed == o))
    }

    fn allow_origin(&self, request: &Request, response: &mut Response) {
        let Some(origin) = self.origin(request) else { return };
        let mut add = |name: &str, value: &str| response.headers.push((name.into(), value.into()));
        // The caller's cookies go only to the origins that are named: never to "anybody".
        if self.cors_origins.iter().any(|o| o == "*") {
            add("Access-Control-Allow-Origin", "*");
        } else {
            add("Access-Control-Allow-Origin", origin);
            add("Access-Control-Allow-Credentials", "true");
            add("Vary", "Origin");
        }
        add("Access-Control-Expose-Headers", &format!("{CORRELATION}, {BUILD}"));
    }

    fn preflight(&self, request: &Request) -> Response {
        if self.origin(request).is_none() {
            return Response::new(403);
        }
        Response::new(204)
            .with("Access-Control-Allow-Methods", "POST, OPTIONS")
            .with("Access-Control-Allow-Headers", format!("Content-Type, Accept, Authorization, {CORRELATION}, {RENDERER}"))
            .with("Access-Control-Max-Age", "3600")
    }
}
