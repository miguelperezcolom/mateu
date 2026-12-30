//! The pages in an axum application.

use crate::http::{Http, IDEMPOTENCY_KEY, Request, Response};
use crate::uploads::Chunks;
use crate::{ActionError, Identity, Mateu, Pending};
use axum::Router;
use axum::body::{Body, BodyDataStream, Bytes};
use axum::extract::{ConnectInfo, Request as Incoming, State};
use axum::http::{HeaderName, HeaderValue, StatusCode};
use futures_core::Stream;
use std::net::SocketAddr;
use std::pin::Pin;
use std::task::{Context, Poll};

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
    let being_written = mateu.dev().is_some();
    let router = Router::new().route(&format!("{base}/mateu/v3/{{*rest}}"), axum::routing::any(serve));
    let router = if being_written { router.route(&format!("{base}/mateu/dev/{{*rest}}"), axum::routing::any(serve)) } else { router };
    let router = if all { router.fallback(serve) } else { router };
    router.with_state(Http::new(mateu))
}

/// Serves the pages at an address, and nothing else.
pub async fn serve_at(mateu: Mateu, address: &str) -> std::io::Result<()> {
    axum::serve(tokio::net::TcpListener::bind(address).await?, routes(mateu, true).into_make_service_with_connect_info::<SocketAddr>()).await
}

/// The body of a request, as it comes.
struct Coming(BodyDataStream);
impl Chunks for Coming {
    fn next(&mut self) -> Pending<'_, Option<Vec<u8>>> {
        Box::pin(async {
            let piece = std::future::poll_fn(|context| Pin::new(&mut self.0).poll_next(context)).await;
            Ok(piece.transpose()?.map(|bytes| bytes.to_vec()))
        })
    }
}

/// A piece on its way, with what gives the next one.
type Piece = Pin<Box<dyn Future<Output = (Box<dyn Chunks>, Result<Option<Vec<u8>>, ActionError>)> + Send>>;

/// An answer as it goes: what there is of it, and the rest.
struct Going(Vec<u8>, Option<Piece>);
impl Going {
    fn piece(mut from: Box<dyn Chunks>) -> Piece {
        Box::pin(async move {
            let piece = from.next().await;
            (from, piece)
        })
    }
}
impl Stream for Going {
    type Item = Result<Bytes, Box<dyn std::error::Error + Send + Sync>>;
    fn poll_next(mut self: Pin<&mut Self>, context: &mut Context<'_>) -> Poll<Option<Self::Item>> {
        if !self.0.is_empty() {
            return Poll::Ready(Some(Ok(std::mem::take(&mut self.0).into())));
        }
        let Some(piece) = &mut self.1 else { return Poll::Ready(None) };
        let Poll::Ready((from, piece)) = piece.as_mut().poll(context) else { return Poll::Pending };
        self.1 = matches!(piece, Ok(Some(_))).then(|| Self::piece(from));
        Poll::Ready(piece.map_err(|why| why.0).map(|p| p.map(Bytes::from)).transpose())
    }
}

async fn serve(State(http): State<Http>, incoming: Incoming) -> axum::response::Response {
    let (parts, body) = incoming.into_parts();
    let text = |(name, value): (&HeaderName, &HeaderValue)| Some((name.to_string(), value.to_str().ok()?.to_string()));
    let request = Request {
        method: parts.method.to_string(),
        path: parts.uri.path_and_query().map_or("/", |p| p.as_str()).into(),
        headers: parts.headers.iter().filter_map(text).collect(),
        body: vec![],
        identity: parts.extensions.get::<Identity>().cloned(),
        address: parts.extensions.get::<ConnectInfo<SocketAddr>>().map(|c| c.0.ip().to_string()),
    };
    let mut body = Coming(body.into_data_stream());
    let (Response { status: code, headers, body }, rest) = if parts.headers.contains_key(IDEMPOTENCY_KEY) {
        // Who sends it will ask again: a change is not cut in the middle because they left.
        let work = tokio::spawn(async move { http.exchange(request, &mut body).await });
        let Ok(answer) = work.await else { return status(StatusCode::INTERNAL_SERVER_ERROR) };
        answer
    } else {
        http.exchange(request, &mut body).await
    };
    let mut response = axum::response::Response::builder().status(code);
    for (name, value) in headers {
        response = response.header(name, value);
    }
    let body = match rest {
        Some(rest) => Body::from_stream(Going(body, Some(Going::piece(rest)))),
        None => Body::from(body),
    };
    response.body(body).unwrap_or_else(|_| status(StatusCode::INTERNAL_SERVER_ERROR))
}

fn status(code: StatusCode) -> axum::response::Response {
    let mut response = axum::response::Response::default();
    *response.status_mut() = code;
    response
}
