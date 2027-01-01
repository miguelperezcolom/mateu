//! What a definition closes is closed: routes, parts of a page, calls and secrets.

use mateu::definitions::{Fetch, Fetched};
use mateu::prelude::*;
use mateu::{BuildError, MateuBuilder};
use serde_json::{Value, json};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};

/// A folder of definitions of its own, gone with the test.
struct Folder(PathBuf);

impl Folder {
    fn with(name: &str, files: &[(&str, &str)]) -> Self {
        let root = Path::new(env!("CARGO_TARGET_TMPDIR")).join(format!("definitions-{name}"));
        let _ = std::fs::remove_dir_all(&root);
        for (file, text) in files {
            let path = root.join(file);
            std::fs::create_dir_all(path.parent().unwrap()).unwrap();
            std::fs::write(path, text).unwrap();
        }
        Self(root)
    }
    fn server(&self) -> MateuBuilder {
        Mateu::new().definitions(&self.0).log(|_| {})
    }
    fn refused(&self) -> String {
        let BuildError(why) = self.server().build().unwrap_err();
        why
    }
}

impl Drop for Folder {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

fn who(roles: &[&str]) -> RequestContext {
    RequestContext { identity: Some(Identity::named("ada").roles(roles.iter().copied())), ..RequestContext::default() }
}

async fn ask(mateu: &Mateu, context: &RequestContext, body: Value) -> Result<Value, String> {
    mateu.answer(&body, context).await.map_err(|refused| refused.to_string())
}

const ROUTES: &str = "
routes:
  - {route: open, layout: open.yaml}
  - route: staff
    layout: secret/staff.yaml
    access: {roles: [staff]}
    children:
      - {route: ':id', layout: member.yaml}
  - {route: locked, layout: open.yaml, readOnlyUnless: {roles: [boss]}}
";
const PAGE: &str = "{type: Form, title: Open, content: [{type: FormField, id: name, label: Name}]}";

fn office(name: &str) -> Folder {
    Folder::with(name, &[("routes.yaml", ROUTES), ("open.yaml", PAGE), ("secret/staff.yaml", PAGE), ("member.yaml", PAGE), ("loose.yaml", PAGE)])
}

#[tokio::test]
async fn a_route_is_closed_whatever_reaches_it() {
    let folder = office("routes");
    let mateu = folder.server().build().unwrap();
    let anybody = RequestContext::default();
    for route in ["/open", "/loose", "/open?x=1"] {
        assert!(ask(&mateu, &anybody, json!({"route": route})).await.unwrap()["fragments"][0]["component"].is_object(), "{route}");
    }
    for route in [
        "/staff",
        "staff/",
        "/staff/7",
        "/staff?x=1",
        "/staff/7/deeper",
        "/secret/staff",
        "/Secret/Staff",
        "/member",
        "/locked",
        "/open/../staff",
        "/open/%2e%2e/staff",
    ] {
        assert!(ask(&mateu, &anybody, json!({"route": route})).await.is_err(), "{route}");
    }
    for route in ["/staff", "/staff/7", "/secret/staff"] {
        assert!(ask(&mateu, &who(&["staff"]), json!({"route": route})).await.is_ok(), "{route}");
    }
    assert!(ask(&mateu, &who(&["boss"]), json!({"route": "/locked"})).await.is_ok());
}

#[tokio::test]
async fn a_catalogue_or_a_file_outside_is_no_page() {
    let folder = office("catalogue");
    let mateu = folder.server().build().unwrap();
    for route in ["/routes", "/../routes", "/%2e%2e/x", "/nothing", "/%ff", "/open/%zz", "//", "/:id"] {
        let answer = ask(&mateu, &RequestContext::default(), json!({"route": route})).await;
        assert!(answer.is_err() || answer.as_ref().unwrap()["messages"][0]["variant"] == "error", "{route}: {answer:?}");
    }
}

#[tokio::test]
async fn the_gates_of_an_interface_hold_for_its_files() {
    let files = [
        ("admin.yaml", "{type: UI, basePath: /admin, home: people, access: {roles: [admin]}, routes: [admin-routes.yaml]}"),
        ("admin-routes.yaml", "type: Routes\nbasePath: admin\nroutes:\n  - {route: people, layout: people.yaml}\n"),
        ("people.yaml", PAGE),
    ];
    let folder = Folder::with("interface", &files);
    let mateu = folder.server().build().unwrap();
    for route in ["/admin", "/admin/people", "/people"] {
        assert!(ask(&mateu, &who(&["staff"]), json!({"route": route})).await.is_err(), "{route}");
        assert!(ask(&mateu, &who(&["admin"]), json!({"route": route})).await.is_ok(), "{route}");
    }
    let from_the_shell = json!({"route": "/people", "consumedRoute": "/admin"});
    assert!(ask(&mateu, &who(&["staff"]), from_the_shell).await.is_err());
}

#[ui("/payroll", title = "Payroll")]
#[derive(Default)]
struct Payroll {
    month: String,
}

#[tokio::test]
async fn a_screen_in_code_is_open_where_its_routes_say() {
    let routes = "routes:\n  - {route: 'hr/:month', viewModel: Payroll, access: {roles: [hr]}}\n";
    let folder = Folder::with("bound", &[("routes.yaml", routes)]);
    let mateu = folder.server().page::<Payroll>().build().unwrap();
    for body in
        [json!({"route": "/hr/may"}), json!({"route": "/payroll"}), json!({"serverSideType": "Payroll"}), json!({"serverSideType": "Payroll", "route": "/x"})]
    {
        assert!(ask(&mateu, &who(&["staff"]), body.clone()).await.is_err(), "{body}");
    }
    let answer = ask(&mateu, &who(&["hr"]), json!({"route": "/hr/may"})).await.unwrap();
    assert_eq!(answer["fragments"][0]["state"]["month"], "may");
    assert_eq!(answer["fragments"][0]["data"]["_routeParams"], json!({"month": "may"}));
}

const PARTS: &str = "
layout:
  type: VerticalLayout
  content:
    - {type: Partial, ref: pay, eyesOnly: {roles: [hr]}}
    - {type: FormField, id: grade, readOnlyUnless: {roles: [hr]}}
    - {type: Button, label: Erase, actionId: erase}
    - {type: Button, label: Archive, actionId: archive}
    - {type: RouteLink, label: Staff, route: staff}
    - {type: Text, text: hello, access: hr}
actions:
  - {id: erase, access: {roles: [hr]}, restAction: {source: {url: 'https://x.example/${state.grade}', method: DELETE, proxy: true, headers: {K: '${secret.KEY}'}}}}
  - {id: raise, restAction: {source: {url: 'https://x.example/${state.grade}/${state.salary}', proxy: true, headers: {K: '${secret.KEY}'}}}}
";

fn parts(name: &str) -> Folder {
    let files = [
        (
            "routes.yaml",
            "routes:\n  - {route: page, layout: page.yaml, state: {grade: 3, salary: 1000}}\n  - {route: staff, layout: page.yaml, access: {roles: [hr]}}\n",
        ),
        ("page.yaml", PARTS),
        ("partials/pay.yaml", "content: [{type: FormField, id: salary}]"),
        ("actions.yaml", "actions: [{id: archive, access: {roles: [hr]}}]"),
    ];
    Folder::with(name, &files)
}

#[tokio::test]
async fn what_the_caller_may_not_see_does_not_travel() {
    let folder = parts("parts");
    let mateu = folder.server().build().unwrap();
    let body = json!({"route": "/page", "componentState": {"salary": 5}});
    let answer = ask(&mateu, &who(&["staff"]), body.clone()).await.unwrap();
    let text = answer.to_string();
    for hidden in ["\"salary\"", "1000", "hello", "RouteLink", "KEY", "erase\",\"restAction"] {
        assert!(!text.contains(hidden), "{hidden} in {text}");
    }
    let children = answer["fragments"][0]["component"]["children"][0]["children"].as_array().unwrap();
    let of = |id: &str| children.iter().find(|c| c["metadata"]["fieldId"] == id || c["metadata"]["actionId"] == id).unwrap();
    assert_eq!(of("grade")["metadata"]["readOnly"], true);
    assert_eq!((&of("erase")["metadata"]["disabled"], &of("archive")["metadata"]["disabled"]), (&json!(true), &json!(true)));
    let whole = ask(&mateu, &who(&["hr"]), body).await.unwrap();
    assert_eq!(whole["fragments"][0]["component"]["children"][0]["children"].as_array().unwrap().len(), 6);
    assert!(!whole.to_string().contains("secret.KEY"));
}

type Calls = Arc<Mutex<Vec<Fetch>>>;

fn recording(answer: Fetched) -> (Calls, impl Fn(Fetch) -> std::future::Ready<Result<Fetched, String>> + Send + Sync + 'static) {
    let calls = Calls::default();
    let into = calls.clone();
    (calls, move |fetch| {
        into.lock().unwrap().push(fetch);
        std::future::ready(Ok(answer.clone()))
    })
}

fn fetch(id: &str, state: Value) -> Value {
    json!({"route": "/page", "actionId": "__restfetch__", "componentState": state, "parameters": {"_sourceKind": "action", "_sourceId": id}})
}

#[tokio::test]
async fn the_server_calls_only_what_the_page_declares_with_what_the_page_says() {
    let folder = parts("calls");
    let (calls, fetcher) = recording(Fetched { status: 200, body: r#"{"done": true}"#.into() });
    let mateu = folder.server().fetcher(fetcher).secrets(|name| (name == "KEY").then(|| "s3cret".into())).build().unwrap();
    let state = json!({"grade": "../9", "salary": 9, "url": "https://evil.example"});
    let answer = ask(&mateu, &who(&["staff"]), fetch("raise", state.clone())).await.unwrap();
    assert_eq!(answer["appData"], json!({"_restfetch": {"done": true}}));
    // The grade is read-only and the salary hidden for the caller: the call has the ones of the page.
    let made = calls.lock().unwrap().remove(0);
    assert_eq!((made.method.as_str(), made.url.as_str()), ("GET", "https://x.example/3/1000"));
    assert!(made.headers.contains(&("K".into(), "s3cret".into())));
    assert!(!answer.to_string().contains("s3cret"));

    let answer = ask(&mateu, &who(&["staff"]), fetch("erase", state.clone())).await.unwrap();
    assert_eq!(answer["appData"], json!({"_restfetch": {}}));
    assert!(calls.lock().unwrap().is_empty(), "an action refused to the caller was run");

    ask(&mateu, &who(&["hr"]), fetch("raise", state)).await.unwrap();
    assert_eq!(calls.lock().unwrap().remove(0).url, "https://x.example/..%2F9/9");
}

#[tokio::test]
async fn a_failed_call_says_what_the_service_says() {
    let folder = parts("failed");
    let body = r#"{"message": "No\u0000 room", "errors": [{"field": "/a/b", "message": "taken"}, 5, {"loc": ["body", "c"], "msg": "bad"}]}"#;
    let (_, fetcher) = recording(Fetched { status: 422, body: body.into() });
    let mateu = folder.server().fetcher(fetcher).build().unwrap();
    let answer = ask(&mateu, &who(&["hr"]), fetch("raise", json!({}))).await.unwrap();
    let expected = json!({"status": 422, "message": "Request failed (HTTP 422)", "detail": "No room", "fieldErrors": {"a.b": "taken", "c": "bad"}});
    assert_eq!(answer["appData"]["_restfetchError"], expected);
}

#[tokio::test]
async fn a_call_of_the_browser_is_not_the_servers() {
    let page = "{type: Form, actions: [{id: go, restAction: {source: people}}, {id: up, restAction: {source: guarded}}], content: []}";
    let sources = "sources:\n  - {name: people, source: {url: 'https://x.example'}}\n  - {name: guarded, stepUp: true, source: {url: 'https://x.example'}}\n";
    let folder = Folder::with("direct", &[("page.yaml", page), ("sources.yaml", sources)]);
    let (calls, fetcher) = recording(Fetched { status: 200, body: String::new() });
    let mateu = folder.server().fetcher(fetcher).build().unwrap();
    for id in ["go", "up"] {
        assert!(ask(&mateu, &RequestContext::default(), fetch(id, json!({}))).await.is_err(), "{id}");
    }
    for odd in [json!({"route": 7, "actionId": "__restfetch__"}), json!({"route": "/page", "actionId": "__restfetch__", "parameters": {"_sourceId": {}}})] {
        assert_eq!(ask(&mateu, &RequestContext::default(), odd).await.unwrap()["appData"], json!({"_restfetch": {}}));
    }
    assert!(calls.lock().unwrap().is_empty());
}

#[ui("/orders", title = "${i18n.orders.title}")]
#[derive(Default)]
struct Orders {
    #[field(label = "orders.customer")]
    customer: String,
    #[field(label = "Total")]
    total: i64,
}

#[tokio::test]
async fn a_text_is_the_one_of_the_language_of_the_request() {
    let list = "{type: Form, title: '${i18n.orders.title}', eyesOnly: {roles: [staff]}, content: [{type: Text, text: 'Only: ${i18n.orders.only}, ${i18n.orders.nope} ${state.x}'}, {type: Text, text: '${i18n.orders.secret}', eyesOnly: {roles: [boss]}}]}";
    let files = [
        ("translations/en.yaml", "messages: {orders: {title: Orders, only: English, customer: Customer, secret: Margins}}"),
        ("es.yaml", "{type: Translations, locale: es, messages: {orders: {title: Pedidos, customer: Cliente}}}"),
        ("list.yaml", list),
        (
            "routes.yaml",
            "routes:\n  - {route: 'all', layout: list.yaml, title: '${i18n.orders.title}', children: [{route: ':id', layout: list.yaml, title: 'N ${route.id}'}]}\n",
        ),
    ];
    let folder = Folder::with("texts", &files);
    let log = Arc::new(Mutex::new(vec![]));
    let into = log.clone();
    let server = folder.server().page::<Orders>().translator(|text, _| (text == "Total").then(|| "${i18n.orders.only}".into()));
    let mateu = server.log(move |line| into.lock().unwrap().push(line.to_string())).build().unwrap();
    let from = |locale: Option<&str>| RequestContext { locale: locale.map(Into::into), ..who(&["staff"]) };
    for (locale, title, customer) in
        [(Some("es-ES"), "Pedidos", "Cliente"), (Some("en"), "Orders", "Customer"), (Some("fr"), "Orders", "Customer"), (None, "Orders", "Customer")]
    {
        let code = ask(&mateu, &from(locale), json!({"route": "/orders"})).await.unwrap().to_string();
        assert!(code.contains(&format!(r#""title":"{title}""#)) && code.contains(&format!(r#""label":"{customer}""#)), "{locale:?}: {code}");
        assert!(code.contains(r#""label":"English""#) && !code.contains("i18n."), "{code}");
        let yaml = ask(&mateu, &from(locale), json!({"route": "/all/7"})).await.unwrap();
        assert_eq!(yaml["fragments"][0]["data"]["_trail"][0]["label"], title);
        assert_eq!(yaml["commands"][0]["data"], title);
        let yaml = yaml.to_string();
        assert!(yaml.contains("Only: English, orders.nope ${state.x}") && !yaml.contains("i18n.") && !yaml.contains("Margins"), "{yaml}");
    }
    let said = log.lock().unwrap().iter().filter(|l| l.contains("orders.nope") && l.contains("'es-ES'")).count();
    assert_eq!(said, 1, "a missing text is said once for each language");
    assert!(ask(&mateu, &RequestContext::default(), json!({"route": "/all"})).await.is_err(), "a text does not open a page");
}

#[test]
fn a_folder_with_a_mistake_does_not_start() {
    type Case<'c> = (&'c str, &'c [(&'c str, &'c str)], &'c str);
    let cases: [Case; 14] = [
        ("texts", &[("translations/es.yaml", "messages: {a: [b]}")], "translations/es.yaml: line 1: the message 'a' is a list"),
        ("texts-line", &[("es.yaml", "type: Translations\nmessages:\n  a: x\n  b:\n    c: [d]\n")], "es.yaml: line 5: the message 'b.c' is a list"),
        ("texts-all", &[("translations/es.yaml", "\nmessages: [a]")], "translations/es.yaml: line 2: 'messages' takes"),
        ("yaml", &[("routes.yaml", "routes:\n  - {route: a, access: {roles: [x]}\n")], "routes.yaml: line"),
        ("gate", &[("a.yaml", "{type: Form, eyesOnly: {role: admin}}")], "a.yaml: 'eyesOnly' takes roles"),
        ("layout", &[("routes.yaml", "routes: [{route: a, layout: none.yaml}]")], "none.yaml"),
        ("partial", &[("a.yaml", "{type: Form, content: [{type: Partial, ref: none}]}")], "a.yaml: there is no partial 'none'"),
        ("outside", &[("a.yaml", "{type: Form, content: [{type: Partial, ref: ../../../a.yaml}]}")], "there is no partial"),
        (
            "cycle",
            &[("a.yaml", "{type: Form, content: [{type: Partial, ref: p}]}"), ("partials/p.yaml", "content: [{type: Partial, ref: p}]")],
            "inside itself",
        ),
        ("component", &[("a.yaml", "{type: Form, content: [{type: ComponentRef, ref: x}]}")], "is not a component"),
        ("step-up", &[("a.yaml", "{type: Form, actions: [{id: x, stepUp: true}]}")], "'stepUp' only counts"),
        ("delta", &[("a.yaml", "{viewModel: Payroll, layoutDelta: {hide: [month]}}")], "not supported"),
        ("twice", &[("sources.yaml", "sources: [{name: s}]"), ("b.yaml", "{type: Sources, sources: [{name: s}]}")], "declared twice"),
        ("type", &[("a.yaml", "{type: Form, content: [{type: FormField, id: a, fieldType: money}]}")], "is not a field type"),
    ];
    for (name, files, expected) in cases {
        let why = Folder::with(&format!("wrong-{name}"), files).refused();
        assert!(why.contains(expected), "{name}: {why}");
    }
    assert!(Mateu::new().definitions("/nowhere/at/all").build().is_err());
}

#[ui("/hours")]
#[derive(Default)]
struct MuseumHours {
    #[field(content_slot("museum.visit.hours", "Open until 18:00"))]
    hours: String,
    #[field(content_slot("museum.visit.offer"))]
    offer: String,
}

#[tokio::test]
async fn a_content_slot_with_nothing_to_say_is_not_painted() {
    let folder = Folder::with(
        "empty-slots",
        &[
            (
                "offers.yaml",
                r#"
type: Form
content:
  - {type: ContentSlot, key: museum.visit.offer, fallback: ' '}
  - type: HorizontalLayout
    flexGrows: [1, 2]
    content:
      - {type: ContentSlot, key: museum.visit.offer}
      - {type: Text, text: Tickets}
  - type: Card
    title: {type: ContentSlot, key: museum.visit.offer}
    content: {type: Text, text: Guided tours}
"#,
            ),
            ("alone.yaml", "{type: ContentSlot, key: museum.visit.offer}"),
        ],
    );
    let server = folder.server().page::<MuseumHours>().content_slot_text(|_, _| Some(String::new())).build().unwrap();
    for (route, kept) in [("/hours", None), ("/offers", Some(["Tickets", "Guided tours"])), ("/alone", None)] {
        let page = ask(&server, &RequestContext::default(), json!({"route": route})).await.unwrap();
        let component = page["fragments"][0]["component"].to_string();
        assert!(!component.contains("slot_") && !component.contains("ContentSlot") && !component.contains("npainted"), "{component}");
        for text in kept.into_iter().flatten() {
            assert!(component.contains(text), "{component}");
        }
        if route == "/offers" {
            // the text keeps the growth of its own position, not that of the slot before it
            assert!(component.contains("flex-grow: 2") && !component.contains("flex-grow: 1"), "{component}");
        }
    }
}

#[tokio::test]
async fn content_slots_render_managed_text_or_the_translated_fallback() {
    let folder = Folder::with(
        "slots",
        &[(
            "visit.yaml",
            r#"
type: Form
content:
  - {type: ContentSlot, key: museum.visit.hours, fallback: 'Open until 18:00', style: 'color: blue'}
"#,
        )],
    );
    for managed in [false, true] {
        let builder = folder.server().page::<MuseumHours>().translator(|s, _| (s == "Open until 18:00").then(|| "Hasta las 18:00".into()));
        let server =
            if managed { builder.content_slot_text(|key, _| (key == "museum.visit.hours").then(|| "Closed today".into())) } else { builder }.build().unwrap();
        for route in ["/hours", "/visit"] {
            let page = ask(&server, &RequestContext::default(), json!({"route": route})).await.unwrap();
            let component = &page["fragments"][0]["component"];
            let rendered = component.to_string();
            assert!(rendered.contains("slot_museum_visit_hours"), "{rendered}");
            assert!(rendered.contains(if managed { "Closed today" } else { "Hasta las 18:00" }), "{rendered}");
            assert!(!rendered.contains("FormField") && !rendered.contains("ContentSlot"));
            if route == "/visit" {
                assert!(rendered.contains("color: blue"));
            }
        }
    }
}

#[ui("/quote", title = "Quote")]
#[derive(Default)]
struct Quote {
    currency: String,
    nights: i64,
    channel: String,
}

#[actions]
impl Quote {
    #[action]
    fn said(&self) -> String {
        format!("{} {} {}", self.currency, self.nights, self.channel)
    }
    #[button("Print")]
    #[shortcut("ctrl+p")]
    fn print(&self) {}
    #[button("Discard")]
    fn discard(&self) -> Component {
        ConfirmDialog::new("Discard it?").confirm_action_id("said").into()
    }
}

#[tokio::test]
async fn a_route_starts_a_page_in_code_with_its_default_parameters() {
    let routes = "
routes:
  - {route: web, viewModel: Quote, defaultParams: {currency: EUR, nights: 1, channel: any}, fixedParams: {channel: web}}
";
    let folder = Folder::with("defaults", &[("routes.yaml", routes)]);
    let mateu = folder.server().page::<Quote>().build().unwrap();
    let anybody = RequestContext::default();
    let page = ask(&mateu, &anybody, json!({"route": "/web"})).await.unwrap();
    let fragment = &page["fragments"][0];
    let state = if fragment["state"].is_object() { &fragment["state"] } else { &fragment["component"]["initialData"] };
    assert_eq!((&state["currency"], &state["nights"], &state["channel"]), (&json!("EUR"), &json!(1), &json!("web")), "{state}");
    // what the browser says wins over a default, and not over what the route fixes
    let said = json!({"route": "/web", "serverSideType": "Quote", "actionId": "said", "componentState": {"currency": "USD", "channel": "phone"}});
    assert_eq!(ask(&mateu, &anybody, said).await.unwrap()["messages"][0]["text"], "USD 1 web");
}

#[tokio::test]
async fn a_button_keeps_its_shortcut_and_a_confirmation_it_answers_opens_over_the_page() {
    let mateu = Mateu::new().page::<Quote>().log(|_| {}).build().unwrap();
    let anybody = RequestContext::default();
    let page = ask(&mateu, &anybody, json!({"route": "/quote"})).await.unwrap().to_string();
    assert!(page.contains(r#""shortcut":"ctrl+p""#), "{page}");
    let answer = ask(&mateu, &anybody, json!({"route": "/quote", "serverSideType": "Quote", "actionId": "discard"})).await.unwrap();
    let fragment = &answer["fragments"][0];
    assert_eq!((&fragment["action"], &fragment["component"]["metadata"]["type"]), (&json!("Add"), &json!("ConfirmDialog")), "{answer}");
    assert_eq!(fragment["component"]["metadata"]["openedCondition"], "true");
}

#[tokio::test]
async fn a_declared_action_sends_its_modal_title() {
    let page =
        "{type: Form, title: T, content: [{type: Button, label: Go, actionId: go}], actions: [{id: go, modalTitle: ' Sure? '}, {id: no, modalTitle: ' '}]}";
    let folder = Folder::with("modal-title", &[("routes.yaml", "routes:\n  - {route: ask, layout: ask.yaml}\n"), ("ask.yaml", page)]);
    let mateu = folder.server().build().unwrap();
    let wire = ask(&mateu, &RequestContext::default(), json!({"route": "/ask"})).await.unwrap().to_string();
    assert!(wire.contains(r#""modalTitle":"Sure?""#), "{wire}");
    assert_eq!(wire.matches("modalTitle").count(), 1, "{wire}");
}

/// A screen with rules of its own, drawn by a file.
#[model]
struct Loan {
    #[field(required)]
    borrower: String,
    #[field(eyes_only(roles = ["desk"]))]
    salary: i64,
    #[field(read_only)]
    fee: i64,
    copies: i64,
    branch: Branch,
}
#[model]
#[derive(Default)]
struct Branch {
    #[field(required)]
    town: String,
    phone: String,
}
impl Default for Loan {
    fn default() -> Self {
        Self { borrower: String::new(), salary: 900, fee: 5, copies: 1, branch: Branch { town: "Alcudia".into(), phone: "11".into() } }
    }
}
#[actions]
impl Loan {
    #[button("Lend")]
    fn lend(&mut self) -> Effect {
        self.copies += 1;
        Effect::Refresh
    }
    #[button("Forgive")]
    #[disabled_unless(roles = ["desk"])]
    fn forgive(&self) -> Message {
        Message::info("forgiven")
    }
    #[button("Burn")]
    #[eyes_only(roles = ["desk"])]
    fn burn(&self) -> Message {
        Message::info("burnt")
    }
    #[action]
    fn peek(&self) -> Message {
        Message::info(format!("fee {} phone {}", self.fee, self.branch.phone))
    }
}

const LOAN: &str = "
pageType: detail
layout:
  type: VerticalLayout
  content:
    - {type: Text, text: 'Loans of ${i18n.town}'}
    - {type: FormField, id: borrower, label: Who}
    - {type: FormField, id: salary, label: Salary}
    - {type: FormField, id: fee, label: Fee}
    - {type: FormField, id: branch-town, label: Town}
    - {type: FormField, id: branch-phone, label: Phone, readOnlyUnless: {roles: [desk]}}
    - {type: FormField, id: copies, required: true}
    - {type: Button, label: Lend it, actionId: lend}
    - {type: Button, label: Forgive, actionId: forgive}
    - {type: Button, label: Burn, actionId: burn}
    - {type: Button, label: Peek, actionId: peek, enabledWhen: 'state.copies > 1', disabledReason: Only one}
";

fn loans(name: &str, page: &str) -> Folder {
    let routes = "routes:\n  - {route: 'loans/:id', viewModel: Loan, layout: loan.yaml}\n  - {route: plain, viewModel: Loan}\n";
    Folder::with(name, &[("routes.yaml", routes), ("loan.yaml", page), ("translations/en.yaml", "messages: {town: Alcudia}")])
}

fn node<'a>(tree: &'a Value, member: &str, id: &str) -> Option<&'a Value> {
    match tree {
        Value::Array(items) => items.iter().find_map(|n| node(n, member, id)),
        Value::Object(members) if tree[member] == id && tree["type"] != "SetDataValue" && members.contains_key("type") => Some(tree),
        Value::Object(members) => members.values().find_map(|n| node(n, member, id)),
        _ => None,
    }
}

#[tokio::test]
async fn a_file_draws_a_screen_in_code_and_the_rules_of_the_code_hold() {
    let folder = loans("over", LOAN);
    let mateu = folder.server().page::<Loan>().build().unwrap();
    let body = |action: &str, state: Value| json!({"route": "/loans/7", "serverSideType": "Loan", "actionId": action, "componentState": state});
    let opened = ask(&mateu, &who(&["staff"]), json!({"route": "/loans/7"})).await.unwrap();
    let component = &opened["fragments"][0]["component"];
    assert_eq!((&component["serverSideType"], &component["pageType"]), (&json!("Loan"), &json!("detail")));
    let tree = &component["children"];
    assert_eq!(tree[0]["metadata"]["type"], "VerticalLayout");
    assert_eq!(tree[0]["children"][0]["metadata"]["text"], "Loans of Alcudia");
    let field = |id: &str| node(tree, "fieldId", id);
    assert_eq!(field("borrower").unwrap()["label"], "Who");
    assert_eq!(field("borrower").unwrap()["required"], true);
    assert_eq!(field("fee").unwrap()["readOnly"], true);
    assert_eq!(field("branch-phone").unwrap()["readOnly"], true);
    assert!(field("copies").unwrap()["readOnly"].is_null() && field("branch-town").unwrap()["readOnly"].is_null());
    assert!(field("salary").is_none() && !opened.to_string().contains("900"));
    let button = |id: &str| node(tree, "actionId", id);
    assert_eq!(button("lend").unwrap()["label"], "Lend it");
    assert_eq!(button("forgive").unwrap()["disabled"], true);
    assert!(button("burn").is_none());
    let state = &component["initialData"];
    assert_eq!((&state["branch"]["town"], &opened["fragments"][0]["state"]["branch-town"]), (&json!("Alcudia"), &json!("Alcudia")));
    let checked = component["validations"].as_array().unwrap();
    for id in ["borrower", "copies"] {
        assert!(checked.iter().any(|v| v["fieldId"] == id), "{id} in {checked:?}");
    }

    // After an action the file still draws it, and the rules of the screen say what is taken of the request.
    let mut posted = state.clone();
    (posted["borrower"], posted["fee"], posted["branch"]["phone"]) = ("Ada".into(), 0.into(), "forged".into());
    let lent = ask(&mateu, &who(&["staff"]), body("lend", posted.clone())).await.unwrap();
    let component = &lent["fragments"][0]["component"];
    assert_eq!(component["children"][0]["metadata"]["type"], "VerticalLayout");
    assert_eq!((&component["initialData"]["copies"], &component["initialData"]["fee"]), (&json!(2), &json!(5)));
    assert_eq!(component["initialData"]["branch"]["phone"], "11");
    let blank = ask(&mateu, &who(&["staff"]), body("lend", state.clone())).await.unwrap();
    assert!(blank["messages"].to_string().contains("Borrower"), "{blank}");
    for action in ["forgive", "burn"] {
        assert!(ask(&mateu, &who(&["staff"]), body(action, posted.clone())).await.is_err(), "{action}");
        assert!(ask(&mateu, &who(&["desk"]), body(action, posted.clone())).await.is_ok(), "{action}");
    }
    // The button of the file says when.
    let peeked = ask(&mateu, &who(&["staff"]), body("peek", posted.clone())).await.unwrap();
    assert_eq!(peeked["messages"][0]["text"], "Only one");
    posted["copies"] = 3.into();
    let peeked = ask(&mateu, &who(&["staff"]), body("peek", posted)).await.unwrap();
    assert_eq!(peeked["messages"][0]["text"], "fee 5 phone 11");

    let plain = ask(&mateu, &who(&["staff"]), json!({"route": "/plain"})).await.unwrap();
    assert_eq!(plain["fragments"][0]["component"]["children"][0]["metadata"]["type"], "Page");
}

#[tokio::test]
async fn a_call_of_the_file_is_made_for_whoever_sees_its_field() {
    let calls = Arc::new(Mutex::new(vec![]));
    let layout = "
layout:
  type: VerticalLayout
  content:
    - {type: FormField, id: borrower, optionsSource: {url: 'https://x.example/${state.fee}', proxy: true}}
    - {type: FormField, id: salary, optionsSource: {url: 'https://x.example/salaries', proxy: true}}
    - {type: FormField, id: copies, eyesOnly: {roles: [desk]}, optionsSource: {url: 'https://x.example/copies', proxy: true}}
";
    let folder = loans("over-calls", layout);
    let seen = calls.clone();
    let server = folder.server().page::<Loan>().fetcher(move |fetch: Fetch| {
        seen.lock().unwrap().push(fetch.url.clone());
        async { Ok::<_, String>(Fetched { status: 200, body: "[]".into() }) }
    });
    let mateu = server.build().unwrap();
    let ask_for = |id: &str| json!({"route": "/loans/7", "serverSideType": "Loan", "actionId": "__restfetch__", "componentState": {"fee": 99}, "parameters": {"_sourceKind": "options", "_sourceId": id}});
    let opened = ask(&mateu, &who(&["staff"]), json!({"route": "/loans/7"})).await.unwrap();
    assert!(opened["fragments"][0]["component"]["actions"].as_array().unwrap().iter().any(|a| a["id"] == "__restfetch__"));
    ask(&mateu, &who(&["staff"]), ask_for("borrower")).await.unwrap();
    assert_eq!(*calls.lock().unwrap(), ["https://x.example/5"]);
    for hidden in ["salary", "copies"] {
        let _ = ask(&mateu, &who(&["staff"]), ask_for(hidden)).await;
    }
    assert_eq!(calls.lock().unwrap().len(), 1);
    ask(&mateu, &who(&["desk"]), ask_for("copies")).await.unwrap();
    assert_eq!(calls.lock().unwrap().len(), 2);
}

#[ui("/hall")]
#[derive(Default)]
struct Hall {
    seats: i64,
}
#[ui("/drawn")]
#[derive(Default)]
struct Drawn {
    seats: i64,
}
impl Page for Drawn {
    fn component(&self) -> Option<Component> {
        Some(Component::view(Hall::default()))
    }
}

#[test]
fn a_file_that_a_screen_in_code_would_ignore_does_not_start() {
    let layout = |rest: &str| format!("viewModel: Hall\n{rest}\nlayout: {{type: VerticalLayout, content: [{{type: FormField, id: seats}}]}}\n");
    let with = |node: &str| format!("viewModel: Hall\nlayout: {{type: VerticalLayout, content: [{node}]}}\n");
    let cases = [
        ("hall.yaml", layout("").replace("viewModel: Hall\n", ""), "write viewModel: Hall"),
        ("other.yaml", "{viewModel: Hall, eyesOnly: {roles: [x]}}".into(), "no layout"),
        ("other.yaml", layout("layoutDelta: {hide: [seats]}"), "'layoutDelta' is not supported"),
        ("other.yaml", layout("triggers: [{type: OnLoad, actionId: count}]"), "its triggers would not run"),
        ("other.yaml", layout("actions: [{id: count}]"), "the action 'count' is not one of Hall"),
        ("other.yaml", with("{type: FormField, id: chairs}"), "the field 'chairs' is not one of Hall"),
        ("other.yaml", with("{type: Button, label: Count, actionId: count}"), "the action 'count' is not one of Hall"),
        ("other.yaml", "viewModel: Hall\nlayout: {type: AppShell}\n".into(), "AppShell"),
        ("other.yaml", layout("").replace("Hall", "Drawn"), "only a form takes a layout"),
    ];
    for (i, (file, text, expected)) in cases.iter().enumerate() {
        let folder = Folder::with(&format!("over-wrong-{i}"), &[(file, text)]);
        let BuildError(why) = folder.server().page::<Hall>().page::<Drawn>().build().map(|_| ()).expect_err(expected);
        assert!(why.contains(expected), "{expected}: {why}");
    }
    let folder = Folder::with("over-right", &[("hall.yaml", &layout(""))]);
    assert!(folder.server().page::<Hall>().build().is_ok());
}

#[model(title = "stay.title")]
#[derive(Default)]
struct Visits {}
impl Crud for Visits {
    type Row = Visitor;
    async fn fetch(&self, _: &str) -> Result<Vec<Visitor>, ActionError> {
        Ok(vec![])
    }
    async fn get(&self, id: &str) -> Result<Option<Visitor>, ActionError> {
        Ok(Some(Visitor { id: id.into(), name: id.replace('_', ".") }))
    }
    async fn save(&self, _: Visitor) -> Result<(), ActionError> {
        Ok(())
    }
    async fn delete(&self, _: &str) -> Result<(), ActionError> {
        Ok(())
    }
}

/// Its title is what the user wrote.
#[model]
#[derive(Default, Clone)]
struct Visitor {
    id: String,
    name: String,
}
impl std::fmt::Display for Visitor {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        if self.name == "expression" { f.write_str("${i18n.stay.title}") } else { f.write_str(&self.name) }
    }
}

#[ui("/visits", title = "${i18n.stay.title}")]
#[derive(Default)]
struct VisitsPage {}
impl Crud for VisitsPage {
    type Row = Visitor;
    async fn fetch(&self, text: &str) -> Result<Vec<Visitor>, ActionError> {
        Visits {}.fetch(text).await
    }
    async fn get(&self, id: &str) -> Result<Option<Visitor>, ActionError> {
        Visits {}.get(id).await
    }
    async fn save(&self, _: Visitor) -> Result<(), ActionError> {
        Ok(())
    }
    async fn delete(&self, _: &str) -> Result<(), ActionError> {
        Ok(())
    }
}

#[ui("/check-in", title = "stay.title", wizard(progress = "steps"))]
#[derive(Default)]
struct CheckIn {
    #[field(step = 1)]
    name: String,
    #[field(step = 2)]
    room: String,
    #[field(subresource, step = 1)]
    visits: Visits,
}
impl Wizard for CheckIn {
    fn step_title(&self, step: i64) -> Option<String> {
        Some(if step == 1 { "${i18n.stay.who}" } else { "stay.room" }.into())
    }
}
#[actions]
impl CheckIn {
    #[action]
    fn tell(&self) -> Message {
        Message::success("${i18n.stay.done}").title("stay.title")
    }
    #[action]
    fn refuse(&self) -> Result<Message, UserError> {
        Err(UserError::new("stay.full"))
    }
    #[action]
    fn greet(&self) -> Message {
        Message::success(format!("Hello, {}", self.name))
    }
}

fn stay(name: &str) -> (Folder, Mateu) {
    let es = "messages: {stay: {title: Estancia, who: Quién, room: Habitación, done: Hecho, full: Completo}}";
    let folder = Folder::with(name, &[("translations/es.yaml", es)]);
    let mateu = folder.server().page::<CheckIn>().page::<VisitsPage>().build().unwrap();
    (folder, mateu)
}

#[tokio::test]
async fn titles_steps_and_messages_are_in_the_language_of_the_request() {
    let (_folder, mateu) = stay("stay");
    let spanish = RequestContext { locale: Some("es".into()), ..RequestContext::default() };
    let wizard = ask(&mateu, &spanish, json!({"route": "/check-in"})).await.unwrap().to_string();
    for text in ["Estancia", "Quién", "Habitación"] {
        assert!(wizard.contains(&format!("\"{text}\"")), "{text}: {wizard}");
    }
    assert!(!wizard.contains("i18n.") && !wizard.contains("stay."), "{wizard}");
    let list = ask(&mateu, &spanish, json!({"route": "/visits"})).await.unwrap().to_string();
    assert!(list.contains("Estancia") && !list.contains("i18n."), "{list}");
    let act = async |action: &str| {
        let body = json!({"route": "/check-in", "actionId": action, "componentState": {"name": "${i18n.stay.title}"}});
        let message = ask(&mateu, &spanish, body).await.unwrap()["messages"][0].clone();
        (message["title"].as_str().unwrap_or_default().to_string(), message["text"].as_str().unwrap_or_default().to_string())
    };
    assert_eq!(act("tell").await, ("Estancia".into(), "Hecho".into()));
    assert_eq!(act("refuse").await.1, "Completo");
    // What the user wrote is not a text of the application.
    assert_eq!(act("greet").await.1, "Hello, ${i18n.stay.title}");
}

#[tokio::test]
async fn what_a_record_says_is_not_translated() {
    let (_folder, mateu) = stay("records");
    let spanish = RequestContext { locale: Some("es".into()), ..RequestContext::default() };
    for (id, shown) in [("stay_title", "stay.title"), ("expression", "\\${i18n.stay.title}")] {
        let page = ask(&mateu, &spanish, json!({"route": format!("/visits/{id}")})).await.unwrap();
        assert_eq!(page["fragments"][0]["component"]["children"][0]["metadata"]["title"], shown);
    }
}

#[tokio::test]
async fn a_call_that_writes_is_made_once_for_its_key() {
    let page = "{type: Form, content: [], actions: [{id: send, restAction: {source: {url: 'https://x.example/orders', method: POST, proxy: true}}}]}";
    let folder = Folder::with("once", &[("page.yaml", page)]);
    let (calls, fetcher) = recording(Fetched { status: 200, body: r#"{"done": true}"#.into() });
    let mateu = folder.server().fetcher(fetcher).build().unwrap();
    let keyed = |key: &str| RequestContext { idempotency_key: Some(key.into()), ..RequestContext::default() };
    for _ in 0..2 {
        let answer = ask(&mateu, &keyed("key-00000001"), fetch("send", json!({}))).await.unwrap();
        assert_eq!(answer["appData"], json!({"_restfetch": {"done": true}}));
    }
    assert_eq!(calls.lock().unwrap().len(), 1);
    // One that failed is made again.
    let (calls, fetcher) = recording(Fetched { status: 503, body: String::new() });
    let mateu = folder.server().fetcher(fetcher).build().unwrap();
    for _ in 0..2 {
        ask(&mateu, &keyed("key-00000001"), fetch("send", json!({}))).await.unwrap();
    }
    assert_eq!(calls.lock().unwrap().len(), 2);
}
