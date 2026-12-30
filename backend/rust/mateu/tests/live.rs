//! What the server says by itself: values of the header, changes in an inbox, who else is on a record.

use mateu::http::{Http, Request};
use mateu::live::{InMemoryPresence, PresenceMember, PresenceStore};
use mateu::prelude::*;
use mateu::uploads::Whole;
use mateu::{Live, MateuBuilder, Route};
use serde_json::{Value, json};
use std::sync::Arc;
use std::time::{Duration, SystemTime};

#[ui("/desk", app(title = "Desk", live_updates = true, presence = true))]
#[derive(Default)]
struct Desk {}
impl AppPage for Desk {
    fn shell(&self) -> Option<AppShell> {
        let day = wire::HeaderValueDto::new().id("day").label("Business date").value("1 May");
        Some(AppShell { wire: wire::AppDto::new().header_values([day]), ..AppShell::default() })
    }
}

#[ui("/other", app(title = "Other", live_updates = true, presence = true))]
#[derive(Default)]
struct Other {}

#[ui("/quiet", app = "Quiet")]
#[derive(Default)]
struct Quiet {}

#[ui("/safe", app(title = "Safe", live_updates = true, presence = true), eyes_only(roles = ["hr"]))]
#[derive(Default)]
struct Safe {}

#[ui("/orders/:id", title = "Order")]
#[derive(Default)]
struct Order {
    id: String,
}

#[ui("/pay/:id", title = "Pay", eyes_only(roles = ["hr"]))]
#[derive(Default)]
struct Pay {
    id: String,
}

#[ui("/work", title = "Work")]
#[derive(Default)]
struct Work {}
#[actions]
impl Work {
    #[button]
    fn export(&self) -> Message {
        Message::success("It is ready").title("Export").persistence("inbox")
    }
}

fn server(with: impl FnOnce(MateuBuilder) -> MateuBuilder) -> Http {
    let app = Mateu::new().page::<Desk>().page::<Other>().page::<Quiet>().page::<Safe>().page::<Order>().page::<Pay>().page::<Work>();
    Http::new(with(app.log(|_| {})).build().unwrap())
}

fn request(kind: &str, app: &str, who: Option<&str>, action: &str, parameters: Value) -> Request {
    let route = format!("/{}", app.to_lowercase());
    let body = json!({"serverSideType": app, "route": route, "consumedRoute": "", "actionId": action, "parameters": parameters}).to_string();
    let headers = vec![("Content-Type".into(), "application/json".into())];
    let path = format!("/mateu/v3/{kind}{route}");
    Request { method: "POST".into(), path, headers, body: body.into(), identity: who.map(Identity::named), ..Request::default() }
}

/// A tab says where it is, and is told who else is there.
async fn at(http: &Http, app: &str, who: Option<&str>, tab: &str, route: &str, view: &str, state: &str) -> Option<Vec<(String, bool)>> {
    let rq = request("sync", app, who, "_presence", json!({"route": route, "view": view, "tab": tab, "state": state}));
    let answer: Value = serde_json::from_str(http.answer(rq).await.text()).unwrap();
    let change = answer["commands"].as_array()?.first()?;
    assert_eq!(change["type"], "PresenceChanged");
    Some(people(&change["data"]))
}
fn people(change: &Value) -> Vec<(String, bool)> {
    change["entries"].as_array().unwrap().iter().map(|e| (e["name"].as_str().unwrap().to_string(), e["editing"] == true)).collect()
}
fn on(name: &str, editing: bool) -> (String, bool) {
    (name.into(), editing)
}

fn commands(event: &[u8]) -> Vec<Value> {
    let text = std::str::from_utf8(event).unwrap();
    let answer: Value = serde_json::from_str(text.strip_prefix("data: ").unwrap().strip_suffix("\n\n").unwrap()).unwrap();
    answer["commands"].as_array().unwrap().clone()
}

/// The stream of an application for somebody: what it says first, and what comes later.
async fn follow(http: &Http, app: &str, who: Option<&str>) -> (Vec<Value>, Option<Box<dyn mateu::uploads::Chunks>>) {
    let mut rq = request("sse", app, who, "_live-updates", json!({}));
    let body = std::mem::take(&mut rq.body);
    let (first, rest) = http.exchange(rq, &mut Whole(body)).await;
    assert_eq!(first.status, 200);
    (commands(&first.body), rest)
}
/// The next thing it says, or nothing if it is quiet.
async fn heard(rest: &mut Option<Box<dyn mateu::uploads::Chunks>>) -> Option<Value> {
    let next = tokio::time::timeout(Duration::from_millis(60), rest.as_mut().unwrap().next()).await.ok()?;
    commands(&next.unwrap().unwrap()).into_iter().next()
}

#[tokio::test]
async fn each_one_sees_the_others_on_a_record() {
    let http = server(|m| m);
    assert_eq!(at(&http, "Desk", Some("ana"), "1", "orders/7", "Order", "viewing").await, Some(vec![]));
    assert_eq!(at(&http, "Desk", Some("bob"), "1", "/orders/7/edit", "Order", "editing").await, Some(vec![on("ana", false)]));
    // Two tabs are one person, who edits if any of them does.
    assert_eq!(at(&http, "Desk", Some("bob"), "2", "orders/7", "Order", "viewing").await, Some(vec![on("ana", false)]));
    assert_eq!(at(&http, "Desk", Some("ana"), "1", "orders/7", "Order", "viewing").await, Some(vec![on("bob", true)]));
    // Not in another record, nor in another application.
    assert_eq!(at(&http, "Desk", Some("eva"), "1", "orders/8", "Order", "viewing").await, Some(vec![]));
    assert_eq!(at(&http, "Other", Some("eva"), "1", "orders/7", "Order", "viewing").await, Some(vec![]));
    assert_eq!(at(&http, "Desk", Some("bob"), "1", "orders/7", "Order", "leave").await, None);
    assert_eq!(at(&http, "Desk", Some("ana"), "1", "orders/7", "Order", "viewing").await, Some(vec![on("bob", false)]));
}

#[tokio::test]
async fn who_may_not_open_a_record_is_not_told_nor_shown() {
    let http = server(|m| m);
    for (app, who, route, view) in [
        ("Desk", None, "orders/7", "Order"),
        // The page is not for them, by its address or by its type.
        ("Desk", Some("bob"), "pay/7", "Pay"),
        ("Desk", Some("bob"), "pay/7", "Order"),
        ("Desk", Some("bob"), "orders/7", "Pay"),
        ("Desk", Some("bob"), "orders/7", "Nothing"),
        ("Desk", Some("bob"), "orders/../pay/7", "Order"),
        // A new record is of nobody yet.
        ("Desk", Some("bob"), "orders/new", "Order"),
        // The application does not say it, and a page does not turn it on.
        ("Quiet", Some("bob"), "orders/7", "Order"),
        ("Work", Some("bob"), "orders/7", "Order"),
    ] {
        assert_eq!(at(&http, app, who, "1", route, view, "editing").await, None, "{app} {route} {view}");
    }
    assert_eq!(at(&http, "Desk", Some("ana"), "1", "orders/7", "Order", "viewing").await, Some(vec![]));
    let closed = request("sync", "Safe", Some("bob"), "_presence", json!({"route": "orders/7", "view": "Order"}));
    assert_eq!(http.answer(closed).await.status, 403);
}

#[tokio::test]
async fn a_tab_that_goes_silent_is_gone() {
    let store: Arc<InMemoryPresence> = Arc::default();
    struct Shared(Arc<InMemoryPresence>);
    impl PresenceStore for Shared {
        fn touch<'a>(&'a self, scope: &'a str, record: &'a str, member: PresenceMember) -> mateu::Pending<'a, bool> {
            self.0.touch(scope, record, member)
        }
        fn leave<'a>(&'a self, scope: &'a str, record: &'a str, user: &'a str, tab: &'a str) -> mateu::Pending<'a, ()> {
            self.0.leave(scope, record, user, tab)
        }
        fn members<'a>(&'a self, scope: &'a str, record: &'a str, after: SystemTime) -> mateu::Pending<'a, Vec<PresenceMember>> {
            self.0.members(scope, record, after)
        }
    }
    let http = server(|m| m.presence_store(Shared(store.clone())));
    for (user, seconds) in [("old", 31), ("new", 25)] {
        let seen = SystemTime::now() - Duration::from_secs(seconds);
        let member = PresenceMember { user: user.into(), tab: "1".into(), editing: false, since: seen, last_seen: seen };
        assert!(store.touch("|Desk", "orders/7|Order", member).await.unwrap());
    }
    assert_eq!(at(&http, "Desk", Some("ana"), "1", "orders/7", "Order", "viewing").await, Some(vec![on("new", false)]));
}

#[tokio::test]
async fn a_stream_says_what_is_of_its_caller() {
    let live = Live::new();
    let http = server(|m| m.live(live.clone()));
    live.header_value("day", "2 May");
    let shell = http.answer(request("sync", "Desk", Some("ana"), "", json!({}))).await;
    assert!(shell.text().contains(r#""headerValues":[{"id":"day","label":"Business date","value":"2 May"}]"#), "{}", shell.text());
    assert!(shell.text().contains(r#""presence":true"#));

    let (first, mut ana) = follow(&http, "Desk", Some("ana")).await;
    assert_eq!(first, [json!({"type": "UpdateHeaderValue", "data": {"id": "day", "value": "2 May"}})]);
    let (_, mut bob) = follow(&http, "Desk", Some("bob")).await;
    let (_, mut nobody) = follow(&http, "Desk", None).await;
    live.header_value("day", "3 May");
    for of in [&mut ana, &mut bob, &mut nobody] {
        assert_eq!(heard(of).await.unwrap()["data"]["value"], "3 May");
    }

    live.notify("ana", AppNotification::new("n1", "For Ana"));
    let told = heard(&mut ana).await.unwrap();
    assert_eq!((&told["type"], &told["data"]["notification"]["title"]), (&json!("NotificationsChanged"), &json!("For Ana")));
    live.remove("ana", "n1");
    assert_eq!(heard(&mut ana).await.unwrap()["data"], json!({"removedId": "n1"}));
    live.refresh("ana");
    assert_eq!(heard(&mut ana).await.unwrap()["data"], json!({}));
    // A message kept in the inbox is told to the other sessions.
    http.answer(request("sync", "Work", Some("ana"), "export", json!({}))).await;
    assert_eq!(heard(&mut ana).await.unwrap()["data"]["notification"]["title"], "Export");
    assert_eq!((heard(&mut bob).await, heard(&mut nobody).await), (None, None));
    live.notify_all(AppNotification::new("n2", "For all"));
    for of in [&mut bob, &mut nobody] {
        assert_eq!(heard(of).await.unwrap()["data"]["notification"]["id"], "n2");
    }

    // Who else is on a record is told to the ones on it.
    heard(&mut ana).await;
    at(&http, "Desk", Some("ana"), "1", "orders/7", "Order", "viewing").await;
    heard(&mut ana).await;
    at(&http, "Desk", Some("luis"), "1", "orders/7", "Order", "editing").await;
    let told = heard(&mut ana).await.unwrap();
    assert_eq!((&told["type"], &told["data"]["key"], people(&told["data"])), (&json!("PresenceChanged"), &json!("orders/7|Order"), vec![on("luis", true)]));
    let since = told["data"]["entries"][0]["since"].as_str().unwrap();
    assert!(since.len() == 20 && since.ends_with('Z'), "{since}");
    assert_eq!((heard(&mut bob).await, heard(&mut nobody).await), (None, None));
}

#[tokio::test]
async fn only_an_application_that_says_so_is_followed() {
    let http = server(|m| m);
    let (first, rest) = follow(&http, "Quiet", Some("ana")).await;
    assert!(first.is_empty() && rest.is_none());
    for app in ["Safe", "Work"] {
        assert_eq!(http.answer(request("sse", app, Some("ana"), "_live-updates", json!({}))).await.status, 403, "{app}");
    }
    // Asked for with no stream, it is what there is now.
    let once = http.answer(request("sync", "Desk", Some("ana"), "_live-updates", json!({}))).await;
    assert_eq!(serde_json::from_str::<Value>(once.text()).unwrap()["commands"], json!([]));
}

/// Over a socket: each thing arrives when it is said.
#[cfg(feature = "axum")]
#[tokio::test]
async fn axum_streams_it() {
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    let live = Live::new();
    let app = mateu::axum::router(Mateu::new().page::<Desk>().live(live.clone()).build().unwrap());
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let address = listener.local_addr().unwrap();
    tokio::spawn(async move { axum::serve(listener, app).await });
    let rq = request("sse", "Desk", None, "_live-updates", json!({}));
    let head = format!("POST {} HTTP/1.1\r\nhost: x\r\ncontent-type: application/json\r\ncontent-length: {}\r\n\r\n", rq.path, rq.body.len());
    let mut socket = tokio::net::TcpStream::connect(address).await.unwrap();
    socket.write_all(head.as_bytes()).await.unwrap();
    socket.write_all(&rq.body).await.unwrap();
    let mut said = String::new();
    let mut buffer = [0; 4096];
    let mut until = async |text: &str| {
        while !said.contains(text) {
            let n = tokio::time::timeout(Duration::from_secs(5), socket.read(&mut buffer)).await.expect(text).unwrap();
            assert!(n > 0, "{said}");
            said.push_str(std::str::from_utf8(&buffer[..n]).unwrap());
        }
    };
    until("wireVersion").await;
    live.header_value("day", "4 May");
    until("4 May").await;
    assert!(said.contains("text/event-stream"), "{said}");
}

#[ui("/rooms", title = "Rooms")]
#[derive(Default)]
struct Rooms;
#[model]
#[derive(Default, Clone)]
struct Room {
    id: String,
}
impl Crud for Rooms {
    type Row = Room;
    async fn fetch(&self, _: &str) -> Result<Vec<Room>, ActionError> {
        Ok(vec![])
    }
    async fn get(&self, _: &str) -> Result<Option<Room>, ActionError> {
        Ok(None)
    }
    async fn save(&self, _: Room) -> Result<(), ActionError> {
        Ok(())
    }
    async fn delete(&self, _: &str) -> Result<(), ActionError> {
        Ok(())
    }
}

/// The page of a record says it is of its list, and a closed route closes the record.
#[tokio::test]
async fn a_record_of_a_list_is_as_open_as_its_address() {
    let closed = |at: &str| Route::to::<Order>(at).eyes_only(mateu::meta::Gate { roles: vec!["hr".into()], ..Default::default() });
    let open = server(|m| m.page::<Rooms>());
    let shut = server(|m| m.page::<Rooms>().route(closed("desk/rooms/:id")));
    let own = server(|m| m.page::<Rooms>().route(closed("rooms/:id")));
    // At an address that is not the list's, the list's own still say who opens its records.
    for (http, route, seen) in [(&open, "rooms/7", true), (&open, "any/7", true), (&shut, "rooms/7", false), (&shut, "rooms", true), (&own, "any/7", false)] {
        let told = at(http, "Desk", Some("ana"), "1", route, "Rooms", "viewing").await;
        assert_eq!(told.is_some(), seen, "{route}");
    }
}

#[tokio::test]
async fn an_application_in_yaml_says_it_too() {
    let root = std::path::Path::new(env!("CARGO_TARGET_TMPDIR")).join("live-yaml");
    let _ = std::fs::remove_dir_all(&root);
    std::fs::create_dir_all(&root).unwrap();
    let routes = "routes:\n  - {route: back, layout: shell.yaml}\n  - {route: back/orders/:id, layout: order.yaml}\n  - {route: back/pay/:id, layout: order.yaml, access: {roles: [hr]}}\n  - {route: plain, layout: plain.yaml}\n";
    let shell = "type: AppShell\ntitle: Back office\nliveUpdates: true\npresence: true\nheaderValues: [{id: day, label: Day, value: '1'}]\nmenu: [{label: Order, route: orders/1}]\n";
    for (file, text) in [
        ("routes.yaml", routes),
        ("shell.yaml", shell),
        ("plain.yaml", "type: AppShell\ntitle: Plain\nmenu: [{label: A, route: a}]\n"),
        ("order.yaml", "type: Text\ntext: Order\n"),
    ] {
        std::fs::write(root.join(file), text).unwrap();
    }
    let live = Live::new();
    let http = Http::new(Mateu::new().definitions(&root).live(live.clone()).log(|_| {}).build().unwrap());
    let ask = |route: &str, action: &str, parameters: Value| {
        let mut rq = request("sync", "", Some("ana"), action, parameters);
        rq.body = String::from_utf8(rq.body).unwrap().replace("\"route\":\"/\"", &format!("\"route\":\"{route}\"")).into();
        rq
    };
    let first = async |rq: Request| serde_json::from_str::<Value>(http.answer(rq).await.text()).unwrap()["commands"][0].clone();
    let present = |route: &str| json!({"route": route, "view": "", "tab": "1", "state": "viewing"});
    assert_eq!(first(ask("/back", "_presence", present("orders/7"))).await["data"], json!({"key": "orders/7|", "entries": []}));
    assert_eq!(first(ask("/back", "_presence", present("pay/7"))).await, Value::Null);
    assert_eq!(first(ask("/plain", "_presence", present("orders/7"))).await, Value::Null);
    live.header_value("day", "2");
    assert_eq!(first(ask("/back", "_live-updates", json!({}))).await["data"], json!({"id": "day", "value": "2"}));
    assert!(http.answer(ask("/back", "", json!({}))).await.text().contains(r#"{"id":"day","label":"Day","value":"2"}"#));
    let _ = std::fs::remove_dir_all(&root);
}
