//! The pages in an axum application.

use crate::http::{Http, MAX_BODY, Request, Response};
use crate::{Identity, Mateu};
use axum::Router;
use axum::body::{Body, to_bytes};
use axum::extract::{Request as Incoming, State};
use axum::http::{HeaderName, HeaderValue, StatusCode};

/// The routes of the protocol, to merge with the application's own. With a web renderer (`HttpOptions::ui`, `MATEU_UI`)
/// its page and its files too, at every address nothing else answers.
///
/// The caller is the [`Identity`] your authentication layer leaves in the request's extensions. With none, the
/// request is anonymous: Mateu reads no token and believes no header.
pub fn router(mateu: Mateu) -> Router {
    let has_page = mateu.renderer().is_some();
    routes(mateu, has_page)
}

fn routes(mateu: Mateu, all: bool) -> Router {
    let base = mateu.http_options().base_url.trim_matches('/').to_string();
    let base = if base.is_empty() { base } else { format!("/{base}") };
    let router = Router::new().route(&format!("{base}/mateu/v3/{{*rest}}"), axum::routing::any(serve));
    let router = if all { router.fallback(serve) } else { router };
    router.with_state(Http::new(mateu))
}

/// Serves the pages at an address, and nothing else.
pub async fn serve_at(mateu: Mateu, address: &str) -> std::io::Result<()> {
    axum::serve(tokio::net::TcpListener::bind(address).await?, routes(mateu, true)).await
}

async fn serve(State(http): State<Http>, incoming: Incoming) -> axum::response::Response {
    let (parts, body) = incoming.into_parts();
    let Ok(body) = to_bytes(body, MAX_BODY).await else {
        return status(StatusCode::PAYLOAD_TOO_LARGE);
    };
    let text = |(name, value): (&HeaderName, &HeaderValue)| Some((name.to_string(), value.to_str().ok()?.to_string()));
    let request = Request {
        method: parts.method.to_string(),
        path: parts.uri.path_and_query().map_or("/", |p| p.as_str()).into(),
        headers: parts.headers.iter().filter_map(text).collect(),
        body: body.to_vec(),
        identity: parts.extensions.get::<Identity>().cloned(),
    };
    let Response { status: code, headers, body } = http.answer(request).await;
    let mut response = axum::response::Response::builder().status(code);
    for (name, value) in headers {
        response = response.header(name, value);
    }
    response.body(Body::from(body)).unwrap_or_else(|_| status(StatusCode::INTERNAL_SERVER_ERROR))
}

fn status(code: StatusCode) -> axum::response::Response {
    let mut response = axum::response::Response::default();
    *response.status_mut() = code;
    response
}
