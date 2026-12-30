//! What the shell asks once it is drawn: the inbox of each user, and the search.

use mateu::inbox::InboxStore;
use mateu::prelude::*;
use mateu::{Forbidden, Pending};
use serde_json::{Value, json};
use std::sync::Mutex;

/// What the application's code was asked, and what is in its inboxes: who, which, whether it was read.
#[derive(Default)]
struct Desk {
    entries: Vec<(&'static str, &'static str, bool)>,
    asked: Vec<String>,
}
// Each test has a thread of its own.
thread_local!(static DESK: std::cell::RefCell<Desk> = std::cell::RefCell::default());

fn asked() -> Vec<String> {
    DESK.with_borrow_mut(|d| std::mem::take(&mut d.asked))
}
fn note(what: String) {
    DESK.with_borrow_mut(|d| d.asked.push(what));
}
fn name(request: &RequestContext) -> &str {
    request.identity.as_ref().map_or("", |who| &who.name)
}

#[ui("", app = "Front desk")]
#[derive(Default)]
struct FrontDesk {}
impl Notifications for FrontDesk {
    async fn notifications(&self, request: &RequestContext) -> Result<Vec<AppNotification>, ActionError> {
        let of = |(_, id, unread): &(&str, &str, bool)| AppNotification {
            unread: *unread,
            has_detail: *id == "a1",
            actions: vec![wire::MessageActionDto::new().label("Approve").action_id("approve")],
            ..AppNotification::new(*id, format!("Request {id}"))
        };
        Ok(DESK.with_borrow(|d| d.entries.iter().filter(|(who, ..)| *who == name(request)).map(of).collect()))
    }
    async fn mark_read(&self, ids: &[String], _: &RequestContext) -> Result<(), ActionError> {
        note(format!("read {}", ids.join(",")));
        DESK.with_borrow_mut(|d| d.entries.iter_mut().filter(|(_, id, _)| ids.iter().any(|i| i == id)).for_each(|e| e.2 = false));
        Ok(())
    }
    async fn act(&self, id: &str, action_id: &str, _: &RequestContext) -> Result<Effect, ActionError> {
        note(format!("{action_id} {id}"));
        Ok(Message::success("Approved").into())
    }
    async fn dismiss(&self, ids: &[String], _: &RequestContext) -> Result<(), ActionError> {
        note(format!("dismiss {}", ids.join(",")));
        Ok(())
    }
    async fn detail(&self, id: &str, _: &RequestContext) -> Result<Effect, ActionError> {
        note(format!("detail {id}"));
        Ok(Drawer::new(format!("Request {id}"), Text::new("What it says")).into())
    }
}
impl GlobalSearch for FrontDesk {
    async fn global_search(&self, text: &str, request: &RequestContext) -> Result<Vec<SearchHit>, ActionError> {
        Ok(vec![SearchHit { category: Some("Guests".into()), ..SearchHit::new(format!("{text} for {}", name(request)), "/guests/1") }])
    }
}

#[ui("/work", title = "Work")]
#[derive(Default)]
struct Work {}
#[actions]
impl Work {
    #[button]
    fn export(&self) -> Message {
        let open = wire::MessageActionDto::new().label("Open").route("/files/1");
        Message::success("It is ready")
            .title("Export")
            .persistence("inbox")
            .action(open)
            .action(wire::MessageActionDto::new().label("Again").action_id("export"))
    }
}

async fn ask(app: &Mateu, who: &str, body: Value) -> Result<Value, Forbidden> {
    let identity = Some(Identity::named(who)).filter(|w| !w.name.is_empty());
    app.answer(&body, &RequestContext { identity, ..RequestContext::default() }).await
}
async fn shell(app: &Mateu, who: &str, action: &str, parameters: Value) -> Result<Value, Forbidden> {
    let of = app.registry().app().unwrap().name;
    ask(app, who, json!({"route": "", "serverSideType": of, "actionId": action, "parameters": parameters, "initiatorComponentId": "bell"})).await
}
fn inbox(answer: &Value) -> Vec<(String, bool)> {
    let fragment = answer["fragments"].as_array().unwrap().last().unwrap();
    assert_eq!((&fragment["targetComponentId"], &fragment["action"]), (&json!("bell"), &json!("Replace")));
    let entries = fragment["data"]["_notifications"].as_array().unwrap();
    entries.iter().map(|e| (e["id"].as_str().unwrap().to_string(), e["unread"].as_bool().unwrap())).collect()
}
fn entry(id: &str, unread: bool) -> (String, bool) {
    (id.into(), unread)
}

fn desk() -> Mateu {
    DESK.set(Desk { entries: vec![("ana", "a1", true), ("ana", "a2", true), ("luis", "l1", true)], asked: vec![] });
    Mateu::new().page::<FrontDesk>().page::<Work>().log(|_| {}).build().unwrap()
}

#[tokio::test]
async fn the_bell_and_the_search_are_answered() {
    let app = desk();
    let drawn = ask(&app, "ana", json!({"route": ""})).await.unwrap();
    let metadata = &drawn["fragments"][0]["component"]["metadata"];
    assert_eq!((&metadata["notificationsEnabled"], &metadata["globalSearchEnabled"]), (&json!(true), &json!(true)));

    let found = shell(&app, "ana", "_globalsearch", json!({"searchText": "eva"})).await.unwrap();
    assert_eq!(found["fragments"][0]["data"], json!({"_globalsearch": [{"label": "eva for ana", "route": "/guests/1", "category": "Guests"}]}));

    let listed = shell(&app, "ana", "_notifications-list", json!({})).await.unwrap();
    assert_eq!(inbox(&listed), [entry("a1", true), entry("a2", true)]);
    let read = shell(&app, "ana", "_notifications-read", json!({"ids": "a2"})).await.unwrap();
    assert_eq!(inbox(&read), [entry("a1", true), entry("a2", false)]);
    let read = shell(&app, "ana", "_notifications-read", json!({"ids": "all"})).await.unwrap();
    assert_eq!((inbox(&read), asked()), (vec![entry("a1", false), entry("a2", false)], vec!["read a2".to_string(), "read a1".into()]));

    let acted = shell(&app, "ana", "_notifications-act", json!({"id": "a1", "actionId": "approve"})).await.unwrap();
    assert_eq!((acted["messages"][0]["text"].as_str(), inbox(&acted).len()), (Some("Approved"), 2));
    let opened = shell(&app, "ana", "_notifications-open", json!({"id": "a1"})).await.unwrap();
    assert_eq!((&opened["fragments"][0]["action"], &opened["fragments"][0]["component"]["metadata"]["headerTitle"]), (&json!("Add"), &json!("Request a1")));
    shell(&app, "ana", "_notifications-dismiss", json!({"ids": ["a1", "a2"]})).await.unwrap();
    assert_eq!(asked(), ["approve a1", "detail a1", "dismiss a1,a2"]);
}

#[tokio::test]
async fn an_entry_is_only_of_its_user() {
    let app = desk();
    let theirs = json!({"id": "l1", "ids": ["l1", "nothing"], "actionId": "approve"});
    for action in ["_notifications-read", "_notifications-dismiss"] {
        let answer = shell(&app, "ana", action, theirs.clone()).await.unwrap();
        assert_eq!(inbox(&answer).len(), 2);
    }
    assert!(shell(&app, "ana", "_notifications-open", theirs.clone()).await.unwrap()["fragments"].as_array().unwrap().is_empty());
    // One of theirs that opens nothing.
    assert!(shell(&app, "ana", "_notifications-open", json!({"id": "a2"})).await.unwrap()["fragments"].as_array().unwrap().is_empty());
    assert!(shell(&app, "ana", "_notifications-act", theirs).await.is_err());
    // Nor what the entry does not offer.
    assert!(shell(&app, "ana", "_notifications-act", json!({"id": "a1", "actionId": "delete"})).await.is_err());
    assert_eq!(asked(), Vec::<String>::new(), "the application's code was asked");
    let nameless = shell(&app, "ana", "_notifications-act", json!({"id": "a1"})).await.unwrap();
    assert_eq!(nameless["messages"][0]["text"], "Which notification, and which action?");
    assert!(inbox(&shell(&app, "", "_notifications-list", json!({})).await.unwrap()).is_empty());
}

#[ui("", app("Plain", inbox = true))]
#[derive(Default)]
struct PlainApp {}

#[tokio::test]
async fn a_message_for_the_inbox_is_kept_for_who_got_it() {
    let app = Mateu::new().page::<PlainApp>().page::<Work>().build().unwrap();
    let export = json!({"route": "/work", "serverSideType": "Work", "actionId": "export"});
    let told = ask(&app, "ana", export.clone()).await.unwrap();
    let key = told["messages"][0]["key"].as_str().unwrap().to_string();
    // Nobody's is only in the session.
    assert!(ask(&app, "", export).await.unwrap()["messages"][0].get("key").is_none());

    let listed = shell(&app, "ana", "_notifications-list", json!({})).await.unwrap();
    let kept = &listed["fragments"][0]["data"]["_notifications"][0];
    assert_eq!((&kept["id"], &kept["title"], &kept["text"], &kept["variant"]), (&json!(key), &json!("Export"), &json!("It is ready"), &json!("success")));
    assert_eq!(kept["actions"], json!([{"label": "Open", "route": "/files/1"}]));
    let when = kept["when"].as_str().unwrap();
    assert!(when.len() == 16 && when.starts_with("20"), "{when}");

    for other in ["luis", ""] {
        assert!(inbox(&shell(&app, other, "_notifications-list", json!({})).await.unwrap()).is_empty(), "{other}");
        shell(&app, other, "_notifications-dismiss", json!({"ids": [key]})).await.unwrap();
    }
    assert!(shell(&app, "ana", "_notifications-act", json!({"id": key, "actionId": "export"})).await.is_err());
    assert_eq!(inbox(&shell(&app, "ana", "_notifications-read", json!({"ids": "all"})).await.unwrap()), [entry(&key, false)]);
    assert!(inbox(&shell(&app, "ana", "_notifications-dismiss", json!({"ids": [key]})).await.unwrap()).is_empty());
}

#[ui("", app("Closed"), eyes_only(roles = ["desk"]))]
#[derive(Default)]
struct ClosedApp {}
impl GlobalSearch for ClosedApp {
    async fn global_search(&self, _: &str, _: &RequestContext) -> Result<Vec<SearchHit>, ActionError> {
        panic!("it was asked")
    }
}

#[tokio::test]
async fn a_closed_application_finds_nothing_and_one_without_them_says_so() {
    let closed = Mateu::new().page::<ClosedApp>().log(|_| {}).build().unwrap();
    assert!(shell(&closed, "ana", "_globalsearch", json!({"searchText": "a"})).await.is_err());
    // Naming a page does not open the application's search.
    assert!(ask(&closed, "ana", json!({"route": "", "actionId": "_globalsearch"})).await.is_err());

    let plain = Mateu::new().page::<PlainApp>().build().unwrap();
    assert_eq!(shell(&plain, "ana", "_globalsearch", json!({})).await.unwrap()["messages"][0]["text"], "This application has no global search");
}

#[test]
fn a_search_that_nobody_would_answer_does_not_start() {
    #[ui("", app = "Promises")]
    #[derive(Default)]
    struct Promises {}
    impl AppPage for Promises {
        fn has_global_search(&self) -> bool {
            true
        }
    }
    #[ui("/not-an-app")]
    #[derive(Default)]
    struct NotAnApp {}
    impl GlobalSearch for NotAnApp {
        async fn global_search(&self, _: &str, _: &RequestContext) -> Result<Vec<SearchHit>, ActionError> {
            Ok(vec![])
        }
    }
    assert!(Mateu::new().page::<Promises>().build().unwrap_err().0.contains("implement GlobalSearch"));
    assert!(Mateu::new().page::<NotAnApp>().build().unwrap_err().0.contains("are of the struct with `app`"));
}

/// A store that is down.
#[derive(Default)]
struct Down(Mutex<usize>);
impl InboxStore for Down {
    fn add<'a>(&'a self, _: &'a str, _: AppNotification) -> Pending<'a, ()> {
        *self.0.lock().unwrap() += 1;
        Box::pin(async { Err(UserError::new("down").into()) })
    }
    fn list<'a>(&'a self, _: &'a str) -> Pending<'a, Vec<AppNotification>> {
        Box::pin(async { Ok(vec![]) })
    }
    fn mark_read<'a>(&'a self, _: &'a str, _: &'a [String]) -> Pending<'a, ()> {
        Box::pin(async { Ok(()) })
    }
    fn dismiss<'a>(&'a self, _: &'a str, _: &'a [String]) -> Pending<'a, ()> {
        Box::pin(async { Ok(()) })
    }
}

#[tokio::test]
async fn what_an_action_did_is_told_when_the_inbox_is_down() {
    let app = Mateu::new().page::<PlainApp>().page::<Work>().inbox_store(Down::default()).log(|_| {}).build().unwrap();
    let told = ask(&app, "ana", json!({"route": "/work", "serverSideType": "Work", "actionId": "export"})).await.unwrap();
    assert_eq!(told["messages"][0]["text"], "It is ready");
}

async fn views(app: &Mateu, who: &str, action: &str, rest: Value) -> Result<Value, String> {
    let mut parameters = json!({"scope": "guests"});
    parameters.as_object_mut().unwrap().extend(rest.as_object().cloned().unwrap());
    let answer = shell(app, who, &format!("_saved-views-{action}"), parameters).await.map_err(|refused| refused.0)?;
    match answer["messages"][0]["text"].as_str() {
        Some(why) => Err(why.into()),
        None => Ok(answer["fragments"][0]["data"]["_savedViews"].clone()),
    }
}

#[tokio::test]
async fn each_user_keeps_their_own_searches() {
    let app = desk();
    let mine = json!({"name": " Mine ", "values": {"name": "x", "empty": "", "tags": ["a", null]}, "isDefault": true});
    let kept = json!([{"name": "Mine", "values": {"name": "x", "tags": ["a"]}, "isDefault": true}]);
    assert_eq!(views(&app, "ana", "save", mine).await.unwrap(), kept);
    assert_eq!(views(&app, "ana", "list", json!({})).await.unwrap(), kept);
    assert_eq!(views(&app, "luis", "list", json!({})).await.unwrap(), json!([]));
    assert_eq!(views(&app, "ana", "list", json!({"scope": "rooms"})).await.unwrap(), json!([]));
    views(&app, "ana", "save", json!({"name": "Other", "values": {"searchText": "z"}, "isDefault": true})).await.unwrap();
    views(&app, "ana", "rename", json!({"name": "Mine", "newName": "Old"})).await.unwrap();
    let names = |views: Value| views.as_array().unwrap().iter().map(|v| (v["name"].as_str().unwrap().to_string(), v["isDefault"] == true)).collect::<Vec<_>>();
    let after = names(views(&app, "ana", "default", json!({"name": "Old"})).await.unwrap());
    assert_eq!(after, [("Other".to_string(), false), ("Old".to_string(), true)]);
    assert_eq!(names(views(&app, "ana", "delete", json!({"name": "Old"})).await.unwrap()), [("Other".to_string(), false)]);
}

#[tokio::test]
async fn a_search_nobody_can_keep_is_refused() {
    let app = desk();
    assert!(views(&app, "", "list", json!({})).await.unwrap_err().contains("not kept here"));
    let in_browser = Mateu::new().page::<FrontDesk>().saved_views_in_browser(true).log(|_| {}).build().unwrap();
    assert!(views(&in_browser, "ana", "list", json!({})).await.unwrap_err().contains("not kept here"));
    for (app, who, says) in [(&app, "ana", true), (&app, "", false), (&in_browser, "ana", false)] {
        let drawn = ask(app, who, json!({"route": ""})).await.unwrap();
        assert_eq!(drawn["fragments"][0]["component"]["metadata"]["savedViewsOnServer"] == true, says);
    }
    let save = |rest: Value| {
        let mut said = json!({"name": "n", "values": {"a": 1}});
        said.as_object_mut().unwrap().extend(rest.as_object().cloned().unwrap());
        said
    };
    for (said, why) in [
        (json!({"values": {"a": {"b": 1}}}), "That view cannot be saved."),
        (json!({"values": {"a": [[1]]}}), "That view cannot be saved."),
        (json!({"values": {"a": "x".repeat(2001)}}), "That view cannot be saved."),
        (json!({"values": {"a": ""}}), "Apply some filters first."),
        (json!({"name": "a\u{1}b"}), "That name is too long."),
        (json!({"name": " "}), "Give the view a name."),
        (json!({"scope": " "}), "Which listing?"),
    ] {
        assert_eq!(views(&app, "ana", "save", save(said)).await.unwrap_err(), why);
    }
    assert_eq!(views(&app, "ana", "default", json!({"name": "no"})).await.unwrap_err(), "That view no longer exists.");
    for n in 0..50 {
        views(&app, "ana", "save", save(json!({"name": format!("v{n}")}))).await.unwrap();
    }
    assert!(views(&app, "ana", "save", save(json!({"name": "one more"}))).await.unwrap_err().contains("too many saved views"));
    assert_eq!(views(&app, "ana", "rename", json!({"name": "v1", "newName": "v2"})).await.unwrap_err(), "A view with that name already exists.");
}

#[ui("/shop", app)]
#[derive(Default)]
struct Shop {}
#[actions]
impl Shop {
    #[menu_item(remote = "/forms-service")]
    fn forms(&self) {}
    #[menu_item("Workflows", group = "Admin", remote = "/wf", explode = true, hidden = true)]
    fn workflow(&self) {}
    #[menu_item(remote = "/secret")]
    #[eyes_only(roles = ["boss"])]
    fn secret(&self) {}
}
#[ui("/coded", app)]
#[derive(Default)]
struct Coded {}
impl AppPage for Coded {
    fn menu(&self) -> Option<Vec<MenuEntry>> {
        let of = |path: &str| MenuEntry::remote(RemoteMenu::new("/sales", path));
        Some(vec![of("/sales"), MenuEntry::new("More", "").submenus([of("/sales-2").label("Others")]), of("")])
    }
}
#[ui("/broken", app)]
#[derive(Default)]
struct Broken {}
#[actions]
impl Broken {
    #[menu_item(explode = true)]
    fn nothing(&self) {}
}

#[tokio::test]
async fn a_menu_has_other_applications() {
    let app = Mateu::new().page::<Shop>().page::<Coded>().log(|_| {}).build().unwrap();
    let drawn = ask(&app, "ana", json!({"route": "/shop"})).await.unwrap()["fragments"][0]["component"]["metadata"].clone();
    let forms = json!({
        "label": "Forms", "path": "/forms", "route": "", "consumedRoute": "", "serverSideType": "", "uriPrefix": "/shop", "visible": true, "remote": true,
        "baseUrl": "/forms-service", "routePrefix": "/forms", "submenus": [], "rules": [],
    });
    assert_eq!((&drawn["menu"][0], &drawn["variant"], drawn["menu"].as_array().unwrap().len()), (&forms, &json!("MENU_ON_TOP"), 2));
    let flows = &drawn["menu"][1]["submenus"][0];
    assert_eq!((&flows["label"], &flows["shellLabel"], &flows["explode"], &flows["visible"]), (&json!("Workflows"), &json!(true), &json!(true), &json!(false)));
    let menu = ask(&app, "ana", json!({"route": "/coded"})).await.unwrap()["fragments"][0]["component"]["metadata"]["menu"].clone();
    assert_eq!((&menu[0]["label"], &menu[0]["routePrefix"], menu.as_array().unwrap().len()), (&json!("Sales"), &json!("/sales"), 2));
    assert_eq!(menu[1]["submenus"][0]["label"], "Others");
    assert!(Mateu::new().page::<Broken>().build().unwrap_err().0.contains("with `remote`"));
}

#[ui("/desk", app = "Desk")]
#[derive(Default)]
struct Desk_ {}
impl AppPage for Desk_ {
    fn context_options(&self, selector: &str) -> Vec<wire::OptionDto> {
        let all: &[(&str, &str)] = if selector == "hotel" { &[("1", "Mirador Centre"), ("2", "Harbour")] } else { &[("x", "Secret")] };
        all.iter().map(|(value, label)| wire::OptionDto::new().value(*value).label(*label)).collect()
    }
}
#[actions]
impl Desk_ {
    #[app_context("Hotel")]
    fn hotel(&self) -> String {
        String::new()
    }
    #[app_context("Ledger")]
    #[eyes_only(roles = ["boss"])]
    fn ledger(&self) -> String {
        String::new()
    }
}

#[tokio::test]
async fn a_selector_is_searched_by_who_has_it() {
    let folder = std::env::temp_dir().join(format!("mateu-selector-{}", std::process::id()));
    std::fs::create_dir_all(&folder).unwrap();
    std::fs::write(folder.join("routes.yaml"), "routes:\n  - {route: office, layout: office.yaml}\n").unwrap();
    std::fs::write(folder.join("office.yaml"), "layout:\n  type: AppShell\n  title: Office\n  contextSelectors:\n    - {fieldName: team, label: Team, options: [{value: a, label: Alpha}, {value: b, label: Beta}]}\n").unwrap();
    let app = Mateu::new().page::<Desk_>().log(|_| {}).build().unwrap();
    let authored = Mateu::new().definitions(&folder).log(|_| {}).build().unwrap();
    std::fs::remove_dir_all(folder).unwrap();
    let ana = RequestContext { identity: Some(Identity::named("ana")), ..RequestContext::default() };
    let search = async |app: &Mateu, route: &str, field: &str, text: &str| {
        let rq = json!({"route": route, "actionId": format!("_appcontext-search-{field}"), "parameters": {"searchText": text}});
        app.answer(&rq, &ana).await.unwrap()
    };
    let found = search(&app, "/desk", "hotel", " MIR").await;
    let one = json!({"content": [{"value": "1", "label": "Mirador Centre"}], "totalElements": 1, "pageSize": 1, "pageNumber": 0});
    assert_eq!(found["fragments"][0]["data"]["_appcontext_hotel"], one);
    assert_eq!(search(&app, "/desk", "hotel", "").await["fragments"][0]["data"]["_appcontext_hotel"]["totalElements"], 2);
    assert_eq!(
        search(&authored, "/office", "team", "be").await["fragments"][0]["data"]["_appcontext_team"]["content"],
        json!([{"value": "b", "label": "Beta"}])
    );
    for field in ["ledger", "nothing"] {
        let answer = search(&app, "/desk", field, "").await.to_string();
        assert!(answer.contains("is not a context selector") && !answer.contains("Secret"));
    }
}
