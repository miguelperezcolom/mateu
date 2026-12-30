//! The files of the `file_upload` fields: what a form may send, where it goes, and how it is given back.

use mateu::http::{Http, HttpOptions, Request, Response};
use mateu::prelude::*;
use mateu::uploads::{FileStorage, IncomingFile, LocalFiles, StoredFile, UploadRequest, UploadTarget};
use mateu::{BuildError, MateuBuilder, Pending};
use serde_json::{Value, json};
use std::path::PathBuf;

#[ui("/claim", title = "Claim")]
#[derive(Default)]
struct Claim {
    #[field(file_upload(".png,.pdf", max_bytes = 10))]
    photo: String,
    #[field(file_upload)]
    papers: Vec<String>,
    #[field(file_upload, read_only)]
    decision: String,
    #[field(file_upload, eyes_only(roles = ["desk"]))]
    notes: String,
    #[field(file_upload(storage = "inline"))]
    small: String,
}

/// A folder of the test's own, gone with it.
struct Folder(PathBuf);
impl Folder {
    fn new(name: &str) -> Self {
        let at = std::env::temp_dir().join(format!("mateu-uploads-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&at);
        Self(at)
    }
    fn files(&self) -> Vec<String> {
        std::fs::read_dir(&self.0).map(|all| all.map(|f| f.unwrap().file_name().into_string().unwrap()).collect()).unwrap_or_default()
    }
}
impl Drop for Folder {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

fn server(with: impl FnOnce(MateuBuilder) -> MateuBuilder) -> Http {
    let options = HttpOptions { cors_origins: Some(vec![]), ..HttpOptions::default() };
    Http::new(with(Mateu::new().page::<Claim>().log(|_| {}).http(options)).build().unwrap())
}
fn local(folder: &Folder) -> LocalFiles {
    LocalFiles::new(&folder.0).served_from("https://app.example/")
}

/// The attributes of the fields of the form, as `who` has it.
async fn form(http: &Http, who: Option<&str>) -> Value {
    let headers = vec![("Content-Type".into(), "application/json".into())];
    let body = br#"{"route":"/claim","consumedRoute":""}"#.to_vec();
    let request =
        Request { method: "POST".into(), path: "/mateu/v3/sync/claim".into(), headers, body, identity: who.map(Identity::named), ..Request::default() };
    let page: Value = serde_json::from_str(http.answer(request).await.text()).unwrap();
    let mut out = json!({});
    fields(&page["fragments"][0]["component"], &mut out);
    out
}
fn fields(node: &Value, out: &mut Value) {
    match node {
        Value::Object(members) if node["type"] == "FormField" => {
            let pairs = members["attributes"].as_array().unwrap().iter();
            out[node["fieldId"].as_str().unwrap()] = pairs.map(|a| (a["key"].as_str().unwrap().to_string(), a["value"].clone())).collect();
        }
        Value::Object(members) => members.values().for_each(|v| fields(v, out)),
        Value::Array(all) => all.iter().for_each(|v| fields(v, out)),
        _ => {}
    }
}

fn upload(ticket: &Value, name: &str, content_type: &str, body: &[u8]) -> Request {
    let headers = [("X-Mateu-Upload-Ticket", ticket.as_str().unwrap_or_default()), ("X-Mateu-File-Name", name), ("Content-Type", content_type)];
    let headers = headers.map(|(n, v)| (n.to_string(), v.to_string())).to_vec();
    Request { method: "POST".into(), path: "/mateu/v3/upload".into(), headers, body: body.into(), identity: None, ..Request::default() }
}
fn json_of(response: &Response) -> Value {
    serde_json::from_str(response.text()).unwrap()
}
fn header<'r>(response: &'r Response, name: &str) -> &'r str {
    response.headers.iter().find(|(n, _)| n.eq_ignore_ascii_case(name)).map_or("", |(_, v)| v.as_str())
}

#[tokio::test]
async fn a_file_goes_to_the_store_and_its_field_has_the_reference() {
    let folder = Folder::new("round");
    let http = server(|m| m.file_storage(local(&folder)));
    let form = form(&http, None).await;
    assert_eq!(
        (&form["photo"]["accept"], &form["photo"]["maxBytes"], &form["photo"]["uploadUrl"]),
        (&json!(".png,.pdf"), &json!("10"), &json!("/mateu/v3/upload"))
    );
    assert_eq!((&form["papers"]["multiple"], &form["small"]), (&json!("true"), &json!({"storage": "inline"})));
    // What the caller cannot write they cannot send either.
    assert_eq!((&form["decision"], &form["notes"]), (&json!({}), &Value::Null));

    let stored = http.answer(upload(&form["photo"]["uploadTicket"], "..%2Fa%C3%B1o%201.png", "text/html", b"0123456789")).await;
    let answer = json_of(&stored);
    assert_eq!((stored.status, &answer["file"]["name"], &answer["file"]["size"]), (200, &json!("año 1.png"), &json!(10)));
    // Only its name was looked at: it is what its name says.
    assert_eq!(answer["file"]["contentType"], "image/png");
    let file = StoredFile::parse(answer["value"].as_str().unwrap()).unwrap();
    assert_eq!(file.url, Some(format!("https://app.example/mateu/v3/files/{}", file.id)));
    let store = local(&folder);
    assert_eq!(std::fs::read(store.path_of(&file.id).unwrap()).unwrap(), b"0123456789");

    let get = |id: &str| Request { method: "GET".into(), path: format!("/mateu/v3/files/{id}"), ..Request::default() };
    let served = http.answer(get(&file.id)).await;
    assert_eq!((served.status, &served.body[..], header(&served, "content-type")), (200, &b"0123456789"[..], "image/png"));
    assert_eq!(header(&served, "content-disposition"), "inline; filename*=UTF-8''a%C3%B1o%201.png");
    store.delete(&file.id).unwrap();
    assert_eq!((http.answer(get(&file.id)).await.status, folder.files()), (404, vec![]));
}

#[tokio::test]
async fn what_a_user_sent_is_not_a_page_of_the_server() {
    let folder = Folder::new("headers");
    let http = server(|m| m.file_storage(local(&folder)));
    let ticket = &form(&http, None).await["papers"]["uploadTicket"];
    for (name, content_type) in [("a.html", "text/html"), ("a.svg", "image/svg+xml"), ("a.pdf", "application/pdf"), ("a", "text/html\u{7f}; x")] {
        let answer = json_of(&http.answer(upload(ticket, name, content_type, b"<script>")).await);
        let path = format!("/mateu/v3/files/{}", answer["file"]["id"].as_str().unwrap());
        let served = http.answer(Request { method: "GET".into(), path, ..Request::default() }).await;
        assert!(header(&served, "content-disposition").starts_with("attachment;"), "{name}");
        assert_eq!(
            (header(&served, "x-content-type-options"), header(&served, "content-security-policy")),
            ("nosniff", "default-src 'none'; sandbox"),
            "{name}"
        );
        assert_eq!(header(&served, "cache-control"), "private, no-store");
    }
    for id in ["", "..%2F..%2Fsecret", "../secret", "0", &"0".repeat(64), &format!("{}.json", "0".repeat(59))] {
        let served = http.answer(Request { method: "GET".into(), path: format!("/mateu/v3/files/{id}"), ..Request::default() }).await;
        assert_eq!(served.status, 404, "{id}");
    }
}

#[tokio::test]
async fn only_who_may_opens_a_file() {
    let folder = Folder::new("readable");
    let own = |_: &str, request: &RequestContext| request.identity.as_ref().is_some_and(|who| who.name == "ana");
    let http = server(|m| m.file_storage(local(&folder).readable_by(own)));
    let ticket = &form(&http, None).await["papers"]["uploadTicket"];
    let id = json_of(&http.answer(upload(ticket, "a.txt", "text/plain", b"x")).await)["file"]["id"].as_str().unwrap().to_string();
    let get = |who: &str| Request { method: "GET".into(), path: format!("/mateu/v3/files/{id}"), identity: Some(Identity::named(who)), ..Request::default() };
    assert_eq!((http.answer(get("ana")).await.status, http.answer(get("luis")).await.status), (200, 404));
    // A store that is not served has no link, and its files are not here.
    let kept = server(|m| m.file_storage(LocalFiles::new(&folder.0)));
    assert_eq!(kept.answer(get("ana")).await.status, 404);
}

#[tokio::test]
async fn a_form_sends_only_what_its_ticket_says() {
    let folder = Folder::new("refused");
    let http = server(|m| m.file_storage(local(&folder)).secret("one"));
    let form = form(&http, None).await;
    let ticket = &form["photo"]["uploadTicket"];
    let forged = json!(ticket.as_str().unwrap().replace('.', "x."));
    let title = |r: &Response| (r.status, json_of(r)["error"].as_str().unwrap().to_string());
    for no_ticket in [&Value::Null, &json!("é.é"), &forged] {
        assert_eq!(title(&http.answer(upload(no_ticket, "a.png", "image/png", b"1")).await), (403, "Forbidden".into()));
    }
    // It is of who was given it, and of a server with the same secret.
    let another = Request { identity: Some(Identity::named("eve")), ..upload(ticket, "a.png", "image/png", b"1") };
    assert_eq!(http.answer(another).await.status, 403);
    let other = server(|m| m.file_storage(local(&folder)).secret("two"));
    assert_eq!(other.answer(upload(ticket, "a.png", "image/png", b"1")).await.status, 403);

    assert_eq!(title(&http.answer(upload(ticket, "a.exe", "image/png", b"1")).await), (415, "Not accepted".into()));
    // With no length said, it is counted while it comes; and nothing of it stays.
    let long = http.answer(upload(ticket, "a.png", "image/png", b"0123456789A")).await;
    assert_eq!((long.status, json_of(&long)["message"].as_str()), (413, Some("This file is too large (max 10 bytes).")));
    let mut said = upload(ticket, "a.png", "image/png", b"1");
    said.headers.push(("content-length".into(), "11".into()));
    assert_eq!(http.answer(said).await.status, 413);
    assert_eq!(folder.files(), Vec::<String>::new());

    // One file, and a few that take its place: the one that was too long counts, the ones refused before do not.
    for n in 1..10 {
        assert_eq!(http.answer(upload(ticket, "a.png", "image/png", b"1")).await.status, 200, "{n}");
    }
    assert_eq!(title(&http.answer(upload(ticket, "a.png", "image/png", b"1")).await), (429, "Too many uploads".into()));
    assert_eq!(http.answer(upload(&form["papers"]["uploadTicket"], "a", "a/b", b"1")).await.status, 200);

    let none = server(|m| m.secret("one"));
    assert_eq!(title(&none.answer(upload(ticket, "a.png", "image/png", b"1")).await), (404, "Not found".into()));
}

/// A store in another place: the browser sends it the bytes.
struct Bucket;
impl FileStorage for Bucket {
    fn direct_uploads(&self) -> bool {
        true
    }
    fn store<'a>(&'a self, _: IncomingFile<'a>, _: &'a RequestContext) -> Pending<'a, StoredFile> {
        Box::pin(async { Err(std::io::Error::other("the key of the bucket is 1234").into()) })
    }
    fn upload_target<'a>(&'a self, upload: UploadRequest, _: &'a RequestContext) -> Pending<'a, Option<UploadTarget>> {
        Box::pin(async move {
            let file = StoredFile { id: "k1".into(), name: Some(upload.name), ..StoredFile::default() };
            let headers = vec![("x-type".into(), upload.content_type)];
            Ok(Some(UploadTarget { url: "https://bucket.example/k1".into(), method: "PUT".into(), headers, file }))
        })
    }
}

#[tokio::test]
async fn a_store_can_take_the_bytes_itself_and_what_fails_in_it_is_not_told() {
    let http = server(|m| m.file_storage(Bucket));
    let form = form(&http, None).await;
    assert_eq!(form["photo"]["uploadDirect"], "true");
    let ask = |ticket: &Value, body: &str| Request { path: "/mateu/v3/upload/target".into(), ..upload(ticket, "", "application/json", body.as_bytes()) };
    let ticket = &form["photo"]["uploadTicket"];
    let target = json_of(&http.answer(ask(ticket, r#"{"name":"a.png","contentType":"text/html","size":9}"#)).await);
    let value = "mateu-file:k1?name=a.png";
    assert_eq!((&target["url"], &target["method"], &target["value"]), (&json!("https://bucket.example/k1"), &json!("PUT"), &json!(value)));
    assert_eq!(target["headers"], json!({"x-type": "image/png"}));
    for (body, status) in [("{", 400), (r#"{"name":"a.exe"}"#, 415), (r#"{"name":"a.png","size":11}"#, 413)] {
        assert_eq!(http.answer(ask(ticket, body)).await.status, status, "{body}");
    }
    assert_eq!(http.answer(ask(&Value::Null, "{}")).await.status, 403);

    let failed = http.answer(upload(ticket, "a.png", "image/png", b"1")).await;
    assert_eq!((failed.status, failed.text().contains("1234"), failed.text().contains("Reference: ")), (500, false, true));
}

#[test]
fn a_store_that_is_not_there_does_not_start() {
    #[ui("/lost")]
    #[derive(Default)]
    struct Lost {
        #[field(file_upload(storage = "vault"))]
        file: String,
    }
    let build = |m: MateuBuilder| m.build().map(|_| ()).unwrap_err();
    let BuildError(why) = build(Mateu::new().page::<Lost>().file_storage(LocalFiles::new("x")));
    assert!(why.contains("Lost.file: no file storage has that name"), "{why}");
    assert!(build(Mateu::new().file_storage(Bucket).file_storage(LocalFiles::new("x"))).0.contains("two file storages"));
    assert!(Mateu::new().page::<Lost>().file_storage(LocalFiles::new("x").named("vault")).build().is_ok());
}

/// Over a socket: a file larger than any other request, that comes and goes in pieces.
#[cfg(feature = "axum")]
#[tokio::test]
async fn a_large_file_goes_through_axum() {
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    const SIZE: usize = 12 * 1024 * 1024;
    let folder = Folder::new("axum");
    let http = server(|m| m.file_storage(local(&folder)).secret("one"));
    let ticket = form(&http, None).await["papers"]["uploadTicket"].as_str().unwrap().to_string();
    let app = mateu::axum::router(Mateu::new().page::<Claim>().file_storage(local(&folder)).secret("one").build().unwrap());
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let address = listener.local_addr().unwrap();
    tokio::spawn(async move { axum::serve(listener, app).await });
    let head = |size: usize| {
        format!(
            "POST /mateu/v3/upload HTTP/1.1\r\nhost: x\r\nconnection: close\r\nx-mateu-upload-ticket: {ticket}\r\nx-mateu-file-name: big.bin\r\ncontent-length: {size}\r\n\r\n"
        )
    };
    let mut socket = tokio::net::TcpStream::connect(address).await.unwrap();
    socket.write_all(head(SIZE).as_bytes()).await.unwrap();
    socket.write_all(&vec![7; SIZE]).await.unwrap();
    let mut answer = String::new();
    socket.read_to_string(&mut answer).await.unwrap();
    assert!(answer.starts_with("HTTP/1.1 200"), "{answer}");
    let answer: Value = serde_json::from_str(answer.split_once("\r\n\r\n").unwrap().1).unwrap();
    assert_eq!(answer["file"]["size"], SIZE);

    let mut socket = tokio::net::TcpStream::connect(address).await.unwrap();
    let get = format!("GET /mateu/v3/files/{} HTTP/1.1\r\nhost: x\r\nconnection: close\r\n\r\n", answer["file"]["id"].as_str().unwrap());
    socket.write_all(get.as_bytes()).await.unwrap();
    let mut file = vec![];
    socket.read_to_end(&mut file).await.unwrap();
    assert!(file.ends_with(&vec![7; SIZE]));

    // Who leaves in the middle leaves nothing behind.
    let mut socket = tokio::net::TcpStream::connect(address).await.unwrap();
    socket.write_all(head(SIZE).as_bytes()).await.unwrap();
    socket.write_all(&vec![7; SIZE / 2]).await.unwrap();
    drop(socket);
    for _ in 0..200 {
        if folder.files().len() == 2 {
            return;
        }
        tokio::time::sleep(std::time::Duration::from_millis(20)).await;
    }
    panic!("{:?}", folder.files());
}
