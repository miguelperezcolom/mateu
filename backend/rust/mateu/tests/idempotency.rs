//! A change sent twice with the same `Idempotency-Key` is made once.

use mateu::http::{Http, Request, Response};
use mateu::idempotency::{Claim, IdempotencyStore, InMemoryKeys};
use mateu::prelude::*;
use mateu::{MateuBuilder, Pending};
use serde_json::{Value, json};
use std::sync::atomic::{AtomicUsize, Ordering::SeqCst};
use std::time::Duration;

/// How often each change was made. A test counts in the one it names.
static RUNS: [AtomicUsize; 13] = [const { AtomicUsize::new(0) }; 13];
fn run(at: usize) -> usize {
    RUNS[at].fetch_add(1, SeqCst) + 1
}
fn runs(at: usize) -> usize {
    RUNS[at].load(SeqCst)
}

#[ui("/orders")]
#[derive(Default)]
struct Orders {
    at: usize,
}

/// Once it is purged it cannot be purged.
impl Page for Orders {
    fn is_hidden(&self, member: &str) -> bool {
        member == "purge" && runs(self.at) > 0
    }
}

#[actions]
impl Orders {
    #[button]
    #[action(offline = "queue")]
    fn place(&self) -> Message {
        Message::success(format!("placed {}", run(self.at)))
    }
    #[action]
    #[eyes_only(roles = ["admin"])]
    fn purge(&self) -> Message {
        Message::success(format!("purged {}", run(self.at)))
    }
    #[action]
    fn fails(&self) -> Result<Message, UserError> {
        match run(self.at) {
            1 => Err(UserError::new("Not now")),
            n => Ok(Message::success(format!("done {n}"))),
        }
    }
    #[action]
    async fn slow(&self) -> Message {
        let n = run(self.at);
        tokio::time::sleep(Duration::from_millis(120)).await;
        run(self.at + 1);
        Message::success(format!("slow {n}"))
    }
}

#[ui("/stock", title = "Stock", edit_in_drawer)]
#[derive(Default)]
struct Stock;

#[model]
#[derive(Default, Clone)]
struct Item {
    id: String,
    name: String,
}

impl Crud for Stock {
    type Row = Item;
    async fn fetch(&self, _: &str) -> Result<Vec<Item>, ActionError> {
        Ok(vec![])
    }
    async fn get(&self, _: &str) -> Result<Option<Item>, ActionError> {
        Ok(None)
    }
    async fn save(&self, item: Item) -> Result<(), ActionError> {
        match (item.name.as_str(), run(11)) {
            ("full", 1) => Err(UserError::new("The store is full").into()),
            _ => Ok(()),
        }
    }
    async fn delete(&self, _: &str) -> Result<(), ActionError> {
        Ok(())
    }
}

fn server(with: impl FnOnce(MateuBuilder) -> MateuBuilder) -> Http {
    Http::new(with(Mateu::new().page::<Orders>().page::<Stock>().page::<Codes>().page::<SignUp>().log(|_| {})).build().unwrap())
}

struct Sent<'a> {
    action: &'a str,
    key: &'a str,
    state: Value,
    who: Option<Identity>,
}
fn sent<'a>(action: &'a str, key: &'a str, at: usize) -> Sent<'a> {
    Sent { action, key, state: json!({"at": at}), who: Some(Identity::named("ana")) }
}
impl Sent<'_> {
    fn request(&self, route: &str) -> Request {
        let body = json!({"route": route, "consumedRoute": "", "actionId": self.action, "componentState": self.state}).to_string();
        let headers = [("Content-Type", "application/json"), ("Idempotency-Key", self.key)].map(|(n, v)| (n.to_string(), v.to_string()));
        let path = format!("/mateu/v3/sync{route}");
        Request { method: "POST".into(), path, headers: headers.into(), body: body.into(), identity: self.who.clone(), ..Request::default() }
    }
    async fn to(&self, http: &Http) -> String {
        said(&http.answer(self.request("/orders")).await)
    }
}
fn said(response: &Response) -> String {
    let answer: Value = serde_json::from_str(response.text()).unwrap();
    let messages = answer["messages"].as_array().cloned().unwrap_or_default();
    messages.iter().map(|m| m["text"].as_str().unwrap().to_string()).collect::<Vec<_>>().join("|")
}

#[tokio::test]
async fn a_repeat_has_the_first_answer_and_changes_nothing() {
    let http = server(|m| m);
    let first = sent("place", "key-00000001", 0);
    assert_eq!((first.to(&http).await, first.to(&http).await), ("placed 1".into(), "placed 1".into()));
    // Another key, another caller, or the same one with other roles: it is another change.
    assert_eq!(sent("place", "key-00000002", 0).to(&http).await, "placed 2");
    assert_eq!(Sent { who: Some(Identity::named("eve")), ..sent("place", "key-00000001", 0) }.to(&http).await, "placed 3");
    assert_eq!(Sent { who: Some(Identity::named("ana").roles(["x"])), ..sent("place", "key-00000001", 0) }.to(&http).await, "placed 4");
    // What does not look like a key is as if it had not come.
    assert_eq!((sent("place", "short", 0).to(&http).await, sent("place", "short", 0).to(&http).await), ("placed 5".into(), "placed 6".into()));
    // With other values it is not the same request.
    let other = Sent { state: json!({"at": 0, "more": 1}), ..sent("place", "key-00000001", 0) };
    assert_eq!(other.to(&http).await, "This key was already used for a different request. Send this one with a new key.");
    assert_eq!(runs(0), 6);
}

#[tokio::test]
async fn who_may_not_do_it_never_reads_the_answer() {
    let http = server(|m| m);
    let admin = Sent { who: Some(Identity::named("ana").roles(["admin"])), ..sent("purge", "key-00000001", 1) };
    assert_eq!(admin.to(&http).await, "purged 1");
    let refused = http.answer(sent("purge", "key-00000001", 1).request("/orders")).await;
    assert_eq!((refused.status, runs(1)), (403, 1));
    // Nor does who could and now cannot, with the same request.
    assert_eq!(http.answer(admin.request("/orders")).await.status, 403);
}

#[tokio::test]
async fn what_failed_is_done_again() {
    let http = server(|m| m);
    let change = sent("fails", "key-00000001", 2);
    assert_eq!((change.to(&http).await, change.to(&http).await, change.to(&http).await), ("Not now".into(), "done 2".into(), "done 2".into()));
    // In a drawer too, where it is said in the form and not in a message.
    let save = |name: &str| Sent { state: json!({"id": "1", "name": name, "_inDrawer": true, "_editing": "new"}), ..sent("create", "key-00000001", 0) };
    let first = http.answer(save("full").request("/stock/new")).await;
    assert!(first.text().contains("The store is full"), "{}", first.text());
    for _ in 0..2 {
        let again = http.answer(save("full").request("/stock/new")).await;
        assert!(again.text().contains("mateu-crud:saved-in-drawer"), "{}", again.text());
    }
    assert_eq!(runs(11), 2);
}

#[tokio::test]
async fn a_repeat_waits_for_the_first() {
    let http = server(|m| m);
    let change = sent("slow", "key-00000001", 3);
    let answers = tokio::join!(change.to(&http), change.to(&http));
    assert_eq!((answers, runs(3)), (("slow 1".into(), "slow 1".into()), 1));
    // Too many at once of one caller: the others are not refused.
    let http = server(|m| m.idempotency_store(InMemoryKeys::limited(10, 1, Duration::from_secs(60))));
    let (first, second) = (sent("slow", "key-00000001", 3), sent("place", "key-00000002", 5));
    let other = Sent { who: None, ..sent("place", "key-00000002", 5) };
    let (_, busy, fine) = tokio::join!(first.to(&http), second.to(&http), other.to(&http));
    assert_eq!((busy.as_str(), fine.as_str()), ("The server is still processing too many requests. Try again in a moment.", "placed 1"));
}

#[tokio::test]
async fn a_change_that_was_cut_does_not_keep_its_key() {
    let http = server(|m| m);
    let change = sent("slow", "key-00000001", 6);
    assert!(tokio::time::timeout(Duration::from_millis(30), change.to(&http)).await.is_err());
    assert_eq!(change.to(&http).await, "slow 2");
}

/// A store that is down.
struct Down;
impl IdempotencyStore for Down {
    fn claim<'a>(&'a self, _: &'a str, _: &'a str, _: &'a str) -> Pending<'a, Claim> {
        Box::pin(async { Err(std::io::Error::other("no store").into()) })
    }
    fn finish<'a>(&'a self, _: &'a str, _: Option<String>) -> Pending<'a, ()> {
        Box::pin(async { Ok(()) })
    }
}

#[tokio::test]
async fn with_no_store_to_ask_nothing_is_changed() {
    let http = server(|m| m.idempotency_store(Down));
    assert!(sent("place", "key-00000001", 8).to(&http).await.contains("An unexpected error occurred"));
    assert_eq!(runs(8), 0);
}

/// Over a socket: who leaves does not cut the change, and reads its answer when they come back.
#[cfg(feature = "axum")]
#[tokio::test]
async fn leaving_does_not_cut_a_change() {
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let address = listener.local_addr().unwrap();
    let app = mateu::axum::router(Mateu::new().page::<Orders>().build().unwrap());
    tokio::spawn(async move { axum::serve(listener, app).await });
    let request = Sent { who: None, ..sent("slow", "key-00000001", 9) }.request("/orders");
    let head: String = request.headers.iter().map(|(n, v)| format!("{n}: {v}\r\n")).collect();
    let text = format!("POST {} HTTP/1.1\r\nhost: x\r\nconnection: close\r\ncontent-length: {}\r\n{head}\r\n", request.path, request.body.len());
    let send = async || {
        let mut socket = tokio::net::TcpStream::connect(address).await.unwrap();
        socket.write_all(text.as_bytes()).await.unwrap();
        socket.write_all(&request.body).await.unwrap();
        socket
    };
    let left = send().await;
    while runs(9) == 0 {
        tokio::time::sleep(Duration::from_millis(5)).await;
    }
    drop(left);
    let mut answer = String::new();
    send().await.read_to_string(&mut answer).await.unwrap();
    assert!(answer.contains("slow 1"), "{answer}");
}

/// Its ids are chosen by who creates the record.
#[ui("/codes", title = "Codes")]
#[derive(Default)]
struct Codes;

#[model]
#[derive(Default, Clone)]
struct Code {
    #[field(label = "Code", editable_only_when_creating)]
    id: String,
    name: String,
}

static CODES: std::sync::Mutex<Vec<Code>> = std::sync::Mutex::new(vec![]);

impl Crud for Codes {
    type Row = Code;
    async fn fetch(&self, _: &str) -> Result<Vec<Code>, ActionError> {
        Ok(CODES.lock().unwrap().clone())
    }
    async fn get(&self, id: &str) -> Result<Option<Code>, ActionError> {
        Ok(CODES.lock().unwrap().iter().find(|c| c.id == id).cloned())
    }
    async fn save(&self, code: Code) -> Result<(), ActionError> {
        CODES.lock().unwrap().push(code);
        Ok(())
    }
    async fn delete(&self, _: &str) -> Result<(), ActionError> {
        Ok(())
    }
}

#[tokio::test]
async fn a_record_created_twice_with_its_own_id_has_the_first_answer() {
    let http = server(|m| m);
    let state = json!({"id": "A1", "name": "First", "_editing": "new"});
    let create = |key| Sent { state: state.clone(), ..sent("create", key, 0) };
    for _ in 0..2 {
        assert_eq!(said(&http.answer(create("key-00000001").request("/codes/new")).await), "Saved");
    }
    let other = said(&http.answer(create("key-00000002").request("/codes/new")).await);
    assert!(other.contains("already exists"), "{other}");
    assert_eq!(CODES.lock().unwrap().len(), 1);
}

/// Who signed up cannot sign up again.
#[ui("/sign-up", title = "Sign up", wizard)]
#[derive(Default)]
struct SignUp {
    #[field(step = 1)]
    name: String,
    #[field(step = 2)]
    done: String,
}
impl Wizard for SignUp {
    fn before_step(&mut self, _: i64, _: i64) -> Option<Effect> {
        (runs(12) > 0).then(|| Message::error("Already signed up").into())
    }
}
#[actions]
impl SignUp {
    #[wizard_completion]
    fn finish_it(&self) -> Message {
        Message::success(format!("signed up {}", run(12)))
    }
}

#[tokio::test]
async fn a_wizard_completed_twice_has_the_first_answer() {
    let http = server(|m| m);
    let complete = |key| Sent { state: json!({"name": "Ana", "__step": 1}), ..sent("finishIt", key, 0) };
    for _ in 0..2 {
        assert_eq!(said(&http.answer(complete("key-00000001").request("/sign-up")).await), "signed up 1");
    }
    assert_eq!(said(&http.answer(complete("key-00000002").request("/sign-up")).await), "Already signed up");
}
