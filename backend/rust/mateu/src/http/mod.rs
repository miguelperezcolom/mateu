//! The protocol over HTTP, with no server: what comes in is a method, a path, headers and bytes.

mod page;
mod renderer;
mod security;
mod uploads;

pub(crate) use renderer::Renderer;
pub use security::SecurityHeaders;
pub use uploads::{FILE_NAME, TICKET};
pub(crate) use uploads::{Uploads, digest_of};

use crate::Mateu;
use crate::context::{Identity, RequestContext};
use crate::core::dev::{EVENTS, Events, RELOAD};
use crate::core::errors;
use crate::core::increment::Streamed;
use crate::core::live::{Stream, UPDATES, event};
use crate::effect::{Answers, Forbidden, Pending};
use crate::uploads::{Chunks, Whole};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use std::collections::VecDeque;
use std::path::PathBuf;
use std::sync::OnceLock;

pub const CORRELATION: &str = "X-Mateu-Correlation-Id";
pub const BUILD: &str = "X-Mateu-Build";
pub const RENDERER: &str = "X-Mateu-Renderer";
/// The same in a request that is sent again.
pub const IDEMPOTENCY_KEY: &str = "Idempotency-Key";
/// The session of a browser, for who has no name.
pub const SESSION: &str = "X-Session-Id";
/// The proof that the user confirmed who they are.
pub const STEP_UP: &str = "X-Mateu-Step-Up";
/// What there is only while the application is being written.
const DEV: &str = "/mateu/dev/";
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
    /// The web renderer whose page is served (`MATEU_UI`): its jar, `mateu-vaadin-<version>.jar`, or the `static/`
    /// folder in it. With none, only the API is.
    pub ui: Option<PathBuf>,
    /// The title of the page while it loads; by default, the application's.
    pub title: Option<String>,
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
    /// Where it comes from, if the host knows.
    pub address: Option<String>,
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
    pub body: Vec<u8>,
}

impl Response {
    fn new(status: u16) -> Self {
        Self { status, ..Self::default() }
    }
    fn with(mut self, name: &str, value: impl Into<String>) -> Self {
        self.headers.push((name.into(), value.into()));
        self
    }
    fn body(mut self, content_type: &str, body: impl Into<Vec<u8>>) -> Self {
        self.body = body.into();
        self.with("Content-Type", content_type)
    }
    /// The body as text; nothing for one that is not.
    pub fn text(&self) -> &str {
        std::str::from_utf8(&self.body).unwrap_or_default()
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

/// The functions of a type are shown by their address, which is another one each time the process starts.
fn without_addresses(text: &str) -> String {
    let mut parts = text.split("0x");
    let first = parts.next().unwrap_or_default().to_string();
    parts.fold(first, |out, part| out + "0x" + part.trim_start_matches(|c: char| c.is_ascii_hexdigit()))
}

/// The same for the same screens, in every instance and after every start.
fn digest(mateu: &Mateu) -> String {
    let mut sha = Sha256::new();
    sha.update(env!("CARGO_PKG_VERSION"));
    for page in mateu.registry().types() {
        sha.update(without_addresses(&format!("{page:?}")));
    }
    for (name, page) in mateu.definitions().specs.pages() {
        sha.update(format!("{name}{}", page.file));
    }
    sha.finalize().iter().take(8).map(|b| format!("{b:02x}")).collect()
}

/// What goes after the body of an answer.
enum Rest {
    Nothing,
    File(Box<dyn Chunks>),
    /// The rest of the answers of an action: they end.
    Answers(Box<dyn Chunks>),
    Live(Box<dyn Chunks>),
}

/// The answers of the streams of an action, as server-sent events.
struct Answered {
    mateu: Mateu,
    context: RequestContext,
    streams: VecDeque<Streamed>,
    answers: Option<(Streamed, Answers)>,
}

impl Chunks for Answered {
    fn next(&mut self) -> Pending<'_, Option<Vec<u8>>> {
        Box::pin(async {
            loop {
                if let Some((streamed, answers)) = self.answers.as_mut() {
                    if let Some(frame) = answers.next().await {
                        let answer = self.mateu.frame(&streamed.rq, &self.context, frame).await;
                        return Ok(Some(event(&answer.wire())));
                    }
                    self.answers = None;
                }
                let Some(streamed) = self.streams.pop_front() else { return Ok(None) };
                self.answers = streamed.take().map(|answers| (streamed, answers));
            }
        })
    }
}

/// The pages of a `Mateu` over HTTP.
#[derive(Debug, Clone)]
pub struct Http {
    mateu: Mateu,
    base_url: String,
    build_id: String,
    title: Option<String>,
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
            title: options.title,
            cors_origins: options.cors_origins.unwrap_or_else(origins),
            security: options.security_headers.unwrap_or_else(SecurityHeaders::from_env).headers(),
            mateu,
        }
    }

    /// The answer, whole. The stream of an application ends after its first event.
    pub async fn answer(&self, mut request: Request) -> Response {
        let mut body = Whole(std::mem::take(&mut request.body));
        let (mut response, rest) = self.begun(request, &mut body).await;
        if let Rest::File(mut rest) | Rest::Answers(mut rest) = rest {
            while let Ok(Some(piece)) = rest.next().await {
                response.body.extend(piece);
            }
        }
        response
    }

    /// The answer to a request whose body, which is not in it, is still coming. What is returned beside the response
    /// goes after its body, a piece at a time.
    pub async fn exchange(&self, request: Request, body: &mut dyn Chunks) -> (Response, Option<Box<dyn Chunks>>) {
        let (response, rest) = self.begun(request, body).await;
        (
            response,
            match rest {
                Rest::Nothing => None,
                Rest::File(rest) | Rest::Answers(rest) | Rest::Live(rest) => Some(rest),
            },
        )
    }

    async fn begun(&self, mut request: Request, body: &mut dyn Chunks) -> (Response, Rest) {
        let path = request.path.split('?').next().unwrap_or_default().to_string();
        let api = path.strip_prefix(&self.base_url).and_then(|p| p.strip_prefix(API)).or_else(|| path.strip_prefix(API));
        let mut rest = Rest::Nothing;
        let mut response = if (api, request.method.as_str()) == (Some("upload"), "POST") {
            self.upload(&request, body).await
        } else {
            loop {
                match body.next().await {
                    Ok(Some(piece)) if request.body.len() + piece.len() > MAX_BODY => return (Response::new(413), Rest::Nothing),
                    Ok(Some(piece)) => request.body.extend(piece),
                    Ok(None) => break,
                    Err(_) => return (Response::new(400), Rest::Nothing),
                }
            }
            match (api.and_then(|api| api.strip_prefix("files/")), request.method.as_str()) {
                (Some(id), "GET" | "HEAD") => {
                    let (file, content) = self.file(&request, id).await;
                    rest = content.map_or(Rest::Nothing, Rest::File);
                    file
                }
                _ if request.method == "GET" && api.is_some_and(|api| api.starts_with("documents/")) => {
                    self.document(&request, &api.unwrap_or_default()["documents/".len()..]).await
                }
                (None, method)
                    if self.mateu.dev().is_some() && (path.starts_with(DEV) || path.strip_prefix(&self.base_url).is_some_and(|p| p.starts_with(DEV))) =>
                {
                    let (told, stream) = self.while_written(&request, &path, method);
                    rest = stream.map_or(Rest::Nothing, |events| Rest::Live(Box::new(events)));
                    told
                }
                _ if (api.is_some_and(|a| a.split('/').next() == Some("sse")), request.method.as_str()) == (true, "POST") => {
                    let (first, after) = self.sync(&request, true).await;
                    rest = after;
                    first
                }
                _ => self.whole(&request, &path, api).await,
            }
        };
        if api.is_some() {
            response = response.with(BUILD, &self.build_id);
            self.allow_origin(&request, &mut response);
        }
        for (name, value) in &self.security {
            if !response.headers.iter().any(|(n, _)| n.eq_ignore_ascii_case(name)) {
                response.headers.push((name.clone(), value.clone()));
            }
        }
        (response, rest)
    }

    /// What a browser asks while the application is being written.
    fn while_written(&self, request: &Request, path: &str, method: &str) -> (Response, Option<Events>) {
        let asked = path.strip_prefix(&self.base_url).filter(|p| p.starts_with(DEV)).unwrap_or(path);
        let (Some(dev), at) = (self.mateu.dev(), asked) else { return (Response::new(404), None) };
        match (at, method) {
            (EVENTS, "GET") => {
                let told = Response::new(200).with("Cache-Control", "no-cache, no-transform").with("X-Accel-Buffering", "no");
                (told.body("text/event-stream", ""), Some(dev.events()))
            }
            (RELOAD, "POST") => {
                let query = request.path.split_once('?').map(|(_, q)| q).unwrap_or_default();
                self.mateu.reload(query.split('&').any(|p| p == "scope=app"));
                (Response::new(204), None)
            }
            _ => (Response::new(404), None),
        }
    }

    async fn whole(&self, request: &Request, path: &str, api: Option<&str>) -> Response {
        let kind = api.and_then(|a| a.split('/').next()).filter(|k| matches!(*k, "sync" | "sse") || matches!(api, Some("upload" | "upload/target")));
        match (kind, request.method.as_str()) {
            (None, "GET" | "HEAD") if api.is_none() => self.page(path, request),
            (None, _) => Response::new(404),
            (Some(_), "OPTIONS") => self.preflight(request),
            (Some("upload"), "POST") => self.upload_target(request).await,
            (Some(_), "POST") => self.sync(request, false).await.0,
            (Some(_), _) => Response::new(405).with("Allow", "POST"),
        }
    }

    /// The token is what lets it through: a tab that opens carries nothing else.
    async fn document(&self, request: &Request, token: &str) -> Response {
        let response = |status| Response::new(status).with("Cache-Control", "no-store");
        match self.mateu.documents().take(token).await {
            Ok(Some(taken)) => {
                let served = response(200)
                    .with("Content-Disposition", taken.disposition)
                    .with("X-Content-Type-Options", "nosniff")
                    .with("Referrer-Policy", "no-referrer")
                    .body(&taken.media_type, taken.content);
                if taken.runs { served.with("Content-Security-Policy", "sandbox") } else { served }
            }
            Ok(None) => response(404),
            Err(why) => {
                errors::logged(&self.mateu, &why, "document", &self.correlation(request));
                response(500)
            }
        }
    }

    fn correlation(&self, request: &Request) -> String {
        clean(request.header(CORRELATION)).unwrap_or_else(|| crate::core::state::random_id()[..12].into())
    }

    /// The page of the renderer at every address of the application, and its files.
    fn page(&self, path: &str, request: &Request) -> Response {
        let html = request.header("accept").is_none_or(|a| a.trim().is_empty() || a.contains("text/html"));
        let of_the_app = path.strip_prefix(&self.base_url).is_some_and(|rest| rest.is_empty() || rest.starts_with('/'));
        let Some(renderer) = self.mateu.renderer() else {
            let at_the_door = of_the_app && path[self.base_url.len()..].trim_matches('/').is_empty() && request.header("accept").is_some();
            return if at_the_door && html { Response::new(404).body(page::HTML, page::hint(&self.base_url)) } else { Response::new(404) };
        };
        // The page of the jar for a static host is not this application's.
        if path == "/index.html" || path == "/_index.html" {
            return Response::new(404);
        }
        let failed = |why: std::io::Error| {
            self.mateu.log(&format!("The renderer cannot be read: {why}"));
            Response::new(500)
        };
        let Some((content_type, compressible)) = page::asset(path) else {
            if !of_the_app || !html || path.starts_with("/mateu/") || path[self.base_url.len()..].starts_with("/mateu/") {
                return Response::new(404);
            }
            let context = RequestContext { locale: language(request.header("accept-language")), ..RequestContext::default() };
            let (title, scheme) = self.mateu.as_it_is_now().window(&context);
            return match renderer.index() {
                Ok(template) => {
                    let mut html = page::rendered(&template, &self.base_url, self.title.as_deref().unwrap_or(&title), scheme.as_deref());
                    if self.mateu.dev().is_some() {
                        html = page::followed(html, &format!("{}{EVENTS}", self.base_url));
                    }
                    Response::new(200).with("Cache-Control", page::REVALIDATE).body(page::HTML, html)
                }
                Err(why) => failed(why),
            };
        };
        let file = match renderer.serve(path, compressible && page::accepts_gzip(request.header("accept-encoding"))) {
            Ok(Some(file)) => file,
            Ok(None) => return Response::new(404),
            Err(why) => return failed(why),
        };
        let mut response = Response::new(200).with("ETag", &file.etag);
        if let Some(policy) = page::cache_control(path) {
            response = response.with("Cache-Control", policy);
        }
        if compressible {
            response = response.with("Vary", "Accept-Encoding");
        }
        if page::has_it(request.header("if-none-match"), &file.etag) {
            return Response { status: 304, ..response };
        }
        if file.gzipped {
            response = response.with("Content-Encoding", "gzip");
        }
        response.body(content_type, file.bytes)
    }

    async fn sync(&self, request: &Request, streamed: bool) -> (Response, Rest) {
        if !is_json(request.header("content-type")) {
            let refused = Response::new(415).body("text/plain; charset=utf-8", "Mateu endpoints accept only application/json bodies");
            return (refused, Rest::Nothing);
        }
        let context = self.context(request);
        let correlation_id = context.correlation_id.clone();
        let body = if request.body.trim_ascii().is_empty() { b"{}" } else { &request.body[..] };
        let (mut following, followed, streaming) = (None, OnceLock::new(), OnceLock::new());
        let answer = match serde_json::from_slice::<Value>(body) {
            Ok(body) => {
                if streamed && body["actionId"] == UPDATES {
                    following = Some(self.mateu.live().follow());
                }
                self.mateu.answered(&body, &context, &followed, streamed.then_some(&streaming)).await
            }
            Err(why) => Ok(self.mateu.error(why.into(), "", &correlation_id)),
        };
        let streams: Vec<Streamed> = streaming.into_inner().unwrap_or_default();
        let response = match answer {
            Ok(answer) if streamed => {
                // An action that streams says everything itself: an empty first answer is not one.
                let says = ["fragments", "messages", "commands"].iter().any(|k| answer[k].as_array().is_some_and(|a| !a.is_empty()));
                let first = if says || streams.is_empty() { event(&answer) } else { vec![] };
                Response::new(200).with("Cache-Control", "no-cache, no-transform").with("X-Accel-Buffering", "no").body("text/event-stream", first)
            }
            Ok(answer) => Response::new(200).body(JSON, answer.to_string()),
            Err(Forbidden(_)) => {
                let message = json!({"variant": "error", "position": "middle", "title": "", "text": "Forbidden", "duration": 0});
                Response::new(403).body(JSON, json!({"messages": [message]}).to_string())
            }
        };
        let rest = match following.zip(followed.into_inner()) {
            Some((following, followed)) => Rest::Live(Box::new(Stream::new(self.mateu.clone(), followed, following))),
            None if !streams.is_empty() => Rest::Answers(Box::new(Answered { mateu: self.mateu.clone(), context, streams: streams.into(), answers: None })),
            None => Rest::Nothing,
        };
        (response.with(CORRELATION, correlation_id), rest)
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
            .with(
                "Access-Control-Allow-Headers",
                format!("Content-Type, Accept, Authorization, {CORRELATION}, {RENDERER}, {IDEMPOTENCY_KEY}, {SESSION}, {STEP_UP}, {TICKET}, {FILE_NAME}"),
            )
            .with("Access-Control-Max-Age", "3600")
    }
}
