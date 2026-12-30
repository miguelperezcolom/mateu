//! The protocol over HTTP: what is refused before any page is looked for, and what every answer carries.

use mateu::http::{Http, HttpOptions, Request, Response, SecurityHeaders};
use mateu::prelude::*;

#[ui("/hello", title = "Hello")]
struct Hello {
    name: String,
}

impl Default for Hello {
    fn default() -> Self {
        Self { name: "Ada".into() }
    }
}

#[actions]
impl Hello {
    #[action]
    fn greet(&self, who: Option<Identity>, call: &Call) -> String {
        format!("{} by {}{}", self.name, who.map_or("nobody".into(), |w| w.name), call.parameters.len())
    }
}

fn http(options: HttpOptions) -> Http {
    Http::new(Mateu::new().page::<Hello>().log(|_| {}).http(options).build().unwrap())
}

fn open() -> Http {
    http(HttpOptions { cors_origins: Some(vec![]), ..HttpOptions::default() })
}

fn post(path: &str, body: impl Into<Vec<u8>>) -> Request {
    let headers = vec![("content-type".into(), "application/json; charset=utf-8".into())];
    Request { method: "POST".into(), path: path.into(), headers, body: body.into(), identity: None, ..Request::default() }
}

fn header<'r>(response: &'r Response, name: &str) -> Option<&'r str> {
    response.headers.iter().find(|(n, _)| n.eq_ignore_ascii_case(name)).map(|(_, v)| v.as_str())
}

const PAGE: &str = r#"{"route":"/hello","consumedRoute":""}"#;
const GREET: &str = r#"{"serverSideType":"Hello","actionId":"greet"}"#;

#[tokio::test]
async fn a_page_is_answered_as_json_or_as_an_event() {
    let sync = open().answer(post("/mateu/v3/sync/hello?x=1", PAGE)).await;
    assert_eq!((sync.status, header(&sync, "content-type")), (200, Some("application/json")));
    assert!(sync.text().contains("\"Hello\""));
    let sse = open().answer(post("/mateu/v3/sse/hello", PAGE)).await;
    assert_eq!((sse.status, header(&sse, "content-type")), (200, Some("text/event-stream")));
    assert!(sse.text().starts_with("data: {") && sse.text().ends_with("}\n\n"));
}

#[tokio::test]
async fn only_json_posts_are_read() {
    for content_type in [None, Some("text/plain"), Some("application/x-www-form-urlencoded"), Some("text/plain; application/json")] {
        let mut request = post("/mateu/v3/sync/hello", GREET);
        request.headers = content_type.map(|t| ("Content-Type".to_string(), t.to_string())).into_iter().collect();
        assert_eq!(open().answer(request).await.status, 415, "{content_type:?}");
    }
    let get = open().answer(Request { method: "GET".into(), ..post("/mateu/v3/sync/hello", "") }).await;
    assert_eq!((get.status, header(&get, "allow")), (405, Some("POST")));
    for path in ["/", "/mateu/v3", "/mateu/v3/other/x", "/mateu/v2/sync/hello", "/mateu/v3/synchro"] {
        assert_eq!(open().answer(post(path, PAGE)).await.status, 404, "{path}");
    }
}

#[tokio::test]
async fn a_body_that_is_not_a_request_is_an_error_the_user_reads() {
    let deep = format!("{}{}", "[".repeat(100_000), "]".repeat(100_000));
    for body in ["{", "nope", "\u{0}", &deep] {
        let answer = open().answer(post("/mateu/v3/sync/hello", body)).await;
        assert_eq!(answer.status, 200);
        assert!(answer.text().contains("An unexpected error occurred. Reference: "), "{}", answer.text());
    }
    assert_eq!(open().answer(post("/mateu/v3/sync/hello", [0xff, 0xfe])).await.status, 200);
    for body in ["", "[]", "null", "3"] {
        assert_eq!(open().answer(post("/mateu/v3/sync/hello", body)).await.status, 200, "{body}");
    }
}

#[tokio::test]
async fn a_refusal_is_a_403_that_does_not_say_why() {
    let answer = open().answer(post("/mateu/v3/sync/hello", r#"{"serverSideType":"Hello","actionId":"drop_tables"}"#)).await;
    assert_eq!(answer.status, 403);
    assert!(answer.text().contains("Forbidden") && !answer.text().contains("drop"));
}

#[tokio::test]
async fn the_caller_is_who_the_host_says() {
    let mut request = post("/mateu/v3/sync/hello", GREET);
    request.headers.push(("authorization".into(), "Bearer eyJhbGciOiJub25lIn0.eyJzdWIiOiJhZG1pbiJ9.".into()));
    assert!(open().answer(request.clone()).await.text().contains("by nobody"));
    request.identity = Some(Identity::named("grace"));
    assert!(open().answer(request).await.text().contains("by grace"));
}

#[tokio::test]
async fn every_answer_carries_the_security_headers_and_a_reference() {
    for request in [post("/mateu/v3/sync/hello", PAGE), post("/nowhere", ""), Request { method: "GET".into(), ..post("/mateu/v3/sync/x", "") }] {
        let answer = open().answer(request).await;
        assert_eq!(header(&answer, "x-content-type-options"), Some("nosniff"));
        assert!(header(&answer, "content-security-policy").is_some());
    }
    let mut request = post("/mateu/v3/sync/hello", PAGE);
    request.headers.push(("x-mateu-correlation-id".into(), "abc\r\nSet-Cookie: a=b".into()));
    assert_eq!(header(&open().answer(request).await, "x-mateu-correlation-id"), Some("abcSet-Cookieab"));
    let own = http(HttpOptions { security_headers: Some(SecurityHeaders::default()), build_id: Some("v7".into()), ..HttpOptions::default() });
    assert_eq!(header(&own.answer(post("/mateu/v3/sync/hello", PAGE)).await, "x-mateu-build"), Some("v7"));
}

#[tokio::test]
async fn no_other_origin_may_call_unless_it_is_named() {
    let from = |origin: &str, method: &str| {
        let mut request = Request { method: method.into(), ..post("/mateu/v3/sync/hello", PAGE) };
        request.headers.push(("Origin".into(), origin.into()));
        request
    };
    let closed = open().answer(from("https://evil.example", "OPTIONS")).await;
    assert_eq!((closed.status, header(&closed, "access-control-allow-origin")), (403, None));
    let named = http(HttpOptions { cors_origins: Some(vec!["https://app.example".into()]), ..HttpOptions::default() });
    let allowed = named.answer(from("https://app.example", "OPTIONS")).await;
    assert_eq!((allowed.status, header(&allowed, "access-control-allow-credentials")), (204, Some("true")));
    assert_eq!(header(&named.answer(from("https://evil.example", "POST")).await, "access-control-allow-origin"), None);
    let anybody = http(HttpOptions { cors_origins: Some(vec!["*".into()]), ..HttpOptions::default() });
    let answer = anybody.answer(from("https://evil.example", "POST")).await;
    assert_eq!((header(&answer, "access-control-allow-origin"), header(&answer, "access-control-allow-credentials")), (Some("*"), None));
}

#[tokio::test]
async fn it_can_be_mounted_under_a_path() {
    let admin = http(HttpOptions { base_url: "admin/".into(), ..HttpOptions::default() });
    assert_eq!(admin.answer(post("/admin/mateu/v3/sync/hello", PAGE)).await.status, 200);
    assert_eq!(admin.answer(post("/administrator/mateu/v3/sync/hello", PAGE)).await.status, 404);
}

/// Over a socket: what axum is given and what it writes.
#[cfg(feature = "axum")]
#[tokio::test]
async fn axum_serves_it() {
    use tokio::io::{AsyncReadExt, AsyncWriteExt};

    let app = mateu::axum::router(Mateu::new().page::<Hello>().build().unwrap()).layer(axum::Extension(Identity::named("grace")));
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let address = listener.local_addr().unwrap();
    tokio::spawn(async move { axum::serve(listener, app).await });

    let send = |head: String, body: Vec<u8>| async move {
        let mut socket = tokio::net::TcpStream::connect(address).await.unwrap();
        socket.write_all(format!("{head}\r\nHost: x\r\nConnection: close\r\nContent-Length: {}\r\n\r\n", body.len()).as_bytes()).await.unwrap();
        let _ = socket.write_all(&body).await;
        let mut said = vec![];
        let _ = socket.read_to_end(&mut said).await;
        String::from_utf8_lossy(&said).into_owned()
    };
    let json = "HTTP/1.1\r\nContent-Type: application/json";
    let said = send(format!("POST /mateu/v3/sync/hello {json}"), GREET.into()).await;
    assert!(said.starts_with("HTTP/1.1 200") && said.contains("Ada by grace0") && said.contains("x-content-type-options"), "{said}");
    let said = send(format!("POST /mateu/v3/sync/hello {json}"), vec![b' '; mateu::http::MAX_BODY + 1]).await;
    assert!(said.is_empty() || said.starts_with("HTTP/1.1 413"), "{said}");
    assert!(send("GET /mateu/v3/sync/hello HTTP/1.1".into(), vec![]).await.starts_with("HTTP/1.1 405"));
}
