//! `who-sees-what/places.json`, as `whoSeesWhat.test.ts`, `untouchedSaves.test.ts`, `lockedFromTheAddress.test.ts` and
//! `wizardKeepsWhatIsHidden.test.ts`.
//!
//! A `layoutDelta`, and a file called as the route of a screen that does not say it is of it, are not supported: the
//! application does not start, so nothing such a file closes is ever open. Those places and guards are asserted to be
//! refused; the ones that remain, and the roles in the code, are walked. `subclasses` and `inherited`
//! say nothing here: a struct has no subclasses. Nor does `byKey`: there
//! are no forms by key. A list of lists of structs (`table`) is drawn by nobody: it is not sent, and stays as it was.

use crate::support::*;
use mateu::component::Dialog;
use mateu::prelude::*;
use mateu::{Component, Mateu, Message};
use serde_json::{Value, json};
use std::cell::RefCell;

macro_rules! page {
    ($(#[$look:meta])* $page:ident) => {
        $(#[$look])*
        struct $page {
            open: String,
            own: String,
            fixed: String,
        }
        impl Default for $page {
            fn default() -> Self {
                Self { open: "OPENVAL".into(), own: "HUSH-own".into(), fixed: "server".into() }
            }
        }
        #[actions]
        impl $page {
            #[button("Act")]
            fn act(&self) -> Message {
                Message::info("HUSH-acted")
            }
            #[button("Tell")]
            fn tell(&self) -> Message {
                Message::info(format!("fixed={}", self.fixed))
            }
        }
    };
}
page!(
    #[model]
    PlacesPage
);
page!(
    #[ui("/own-page")]
    PlacesOwnPage
);

#[ui("/other-page")]
#[derive(Default)]
struct PlacesOtherPage {
    name: String,
}

#[ui("/host-page")]
#[derive(Default)]
struct PlacesHostPage {
    name: String,
}
#[actions]
impl PlacesHostPage {
    #[button("Dialog")]
    fn dialog(&self) -> Dialog {
        Dialog::new("d", Component::view(PlacesPage::default()))
    }
    #[button("Own dialog")]
    fn own_dialog(&self) -> Dialog {
        Dialog::new("d", Component::view(PlacesOwnPage::default()))
    }
}

/// Pages that have the screen inside.
macro_rules! holds {
    ($holder:ident, $mid:ident, $page:ident) => {
        #[model]
        #[derive(Default)]
        struct $mid {
            held: $page,
        }
        #[model]
        struct $holder {
            held: $page,
            many: Vec<$page>,
            mid: $mid,
        }
        impl Default for $holder {
            fn default() -> Self {
                Self { held: $page::default(), many: vec![$page::default()], mid: $mid::default() }
            }
        }
        #[actions]
        impl $holder {
            #[button("Kept")]
            fn kept(&self) -> Message {
                let all = [&self.held, &self.mid.held].into_iter().chain(&self.many);
                let kept = all.into_iter().all(|one| one.own == "HUSH-own" && one.fixed == "server");
                Message::info(if kept { "is-kept" } else { "is-changed" })
            }
        }
    };
}
holds!(HoldsPage, MidPage, PlacesPage);
holds!(HoldsOwn, MidOwn, PlacesOwnPage);

fn files_of(place: &Value, with: &[(&str, &str)]) -> Vec<(String, String)> {
    let files = place["files"].as_object().unwrap();
    files.iter().map(|(name, text)| (name.clone(), with.iter().fold(text.as_str().unwrap().to_string(), |t, (mark, by)| t.replace(mark, by)))).collect()
}

#[tokio::test]
async fn every_place_of_a_definition_closes_what_it_is_on() {
    let table = table("who-sees-what/places");
    let (mut walked, mut unsupported, mut wrong) = (0, 0, vec![]);
    for place in list(&table["places"]) {
        for key in list(&table["keys"][place["keys"].as_str().unwrap()]) {
            let key = key.as_str().unwrap();
            let files = files_of(place, &[("<key>", key), ("{page}", "PlacesPage")]);
            let with_a_delta = files.iter().any(|(_, text)| text.contains("layoutDelta"));
            let built = with_files(Mateu::new().page::<PlacesPage>(), files);
            if with_a_delta {
                unsupported += 1;
                if built.is_ok() {
                    wrong.push(format!("{} | {key}: starts", place["place"]));
                }
                continue;
            }
            walked += 1;
            let mateu = built.unwrap_or_else(|e| panic!("{} | {key}: {e}", place["place"]));
            let body = json!({
                "route": place["at"].as_str().unwrap_or("/p"), "consumedRoute": "_empty", "serverSideType": if place["typed"] == true { "PlacesPage" } else { "" },
                "actionId": place["action"].as_str().unwrap_or_default(), "componentState": place.get("state").cloned().unwrap_or(json!({})),
            });
            let hush = |answer: &Option<Value>| answer.as_ref().is_some_and(|a| a.to_string().contains("HUSH"));
            let (staff, boss) = (ask(&mateu, "staff", body.clone()).await, ask(&mateu, "boss", body).await);
            if hush(&staff) || (place["boss"] != false && !hush(&boss)) {
                wrong.push(format!("{} | {key}: staff {}, boss {}", place["place"], brief(&staff), brief(&boss)));
            }
        }
    }
    assert!(wrong.is_empty(), "{}", wrong.join("\n"));
    assert_eq!((walked, unsupported), (263, 15));
}

#[tokio::test]
async fn what_closes_a_class_closes_it_whatever_the_request_names() {
    let table = table("who-sees-what/places");
    let any = &table["anyRoute"];
    let (mut walked, mut unsupported) = (vec![], 0);
    for guard in list(&any["guards"]).iter().filter(|g| g["only"].is_null()) {
        let class = if guard["class"] == "page" { "PlacesPage" } else { "PlacesOwnPage" };
        let app = || {
            Mateu::new().page::<PlacesPage>().page::<PlacesOwnPage>().page::<PlacesOtherPage>().page::<PlacesHostPage>().page::<HoldsPage>().page::<HoldsOwn>()
        };
        let mut files = files_of(guard, &[("{page}", "PlacesPage"), ("{class}", class)]);
        if let Some((_, text)) = files.iter_mut().find(|(name, _)| name == "own-page.yaml") {
            // One that does not say it is of the screen would be a drawing nobody sees.
            assert!(with_files(app(), files_of(guard, &[("{class}", class)])).is_err(), "{} starts", guard["guard"]);
            unsupported += 1;
            text.insert_str(0, "viewModel: PlacesOwnPage\n");
        }
        let mateu = with_files(app(), files).unwrap_or_else(|e| panic!("{}: {e}", guard["guard"]));
        let name = |mark: &Value| {
            if mark == "{class}" {
                class
            } else if mark == "{other}" {
                "PlacesOtherPage"
            } else {
                ""
            }
        };
        let body = |route: &Value, consumed: &Value, class: &str, action: &str| json!({"route": route, "consumedRoute": consumed, "serverSideType": class, "actionId": action, "componentState": {"fixed": "forged"}});
        // `tell` is closed with the page; when only parts of it are, it says what the server has.
        let leaks = if guard["hosted"] == false { "fixed=" } else { "fixed=forged" };
        let mut seen = vec![];
        let empty = vec![];
        let routes = list(&any["routes"]).iter().chain(guard["routes"].as_array().unwrap_or(&empty));
        for route in routes.filter(|r| !list(&guard["skip"]).contains(r) && **r != guard["open"]) {
            for consumed in list(&any["consumed"]) {
                for of in list(&any["types"]) {
                    for action in ["", "act", "tell"] {
                        let answer = ask(&mateu, "staff", body(route, consumed, name(of), action)).await;
                        if answer.is_some_and(|a| a.to_string().contains("HUSH") || a.to_string().contains(leaks)) {
                            seen.push(format!("{action} at {route}, consumed {consumed}, {of}"));
                        }
                    }
                }
            }
        }
        assert!(seen.is_empty(), "{}: {}", guard["guard"], seen.join("\n"));
        let at = |class: &'static str, action: &'static str| ask(&mateu, "boss", body(&guard["at"], &json!(""), class, action));
        assert!(at("", "").await.unwrap().to_string().contains("HUSH-own"), "{}", guard["guard"]);
        assert!(at(class, "act").await.unwrap().to_string().contains("HUSH-acted"), "{}", guard["guard"]);
        let dialog = if class == "PlacesPage" { "dialog" } else { "ownDialog" };
        let shown = ask(&mateu, "boss", body(&json!("/host-page"), &json!(""), "PlacesHostPage", dialog)).await;
        assert!(shown.as_ref().is_some_and(|a| a.to_string().contains("HUSH-own")), "{}: {}", guard["guard"], brief(&shown));
        let hosted = |who: &'static str| ask(&mateu, who, body(&json!("/host-page"), &json!(""), class, "tell"));
        let told = |a: Option<Value>| a.map(|a| a.to_string()).unwrap_or_default();
        assert_eq!(told(hosted("staff").await).contains("fixed=server"), guard["hosted"] != false, "{}", guard["guard"]);
        assert!(told(hosted("boss").await).contains("fixed=forged"), "{}", guard["guard"]);
        if guard["hosted"] != false {
            let holder = if class == "PlacesPage" { "HoldsPage" } else { "HoldsOwn" };
            for (state, posts) in [
                (json!({"held": "<it>"}), &any["posts"]),
                (json!({"many": ["<it>"]}), &any["posts"]),
                (json!({"many": [{"open": "x"}, "<it>"]}), &any["posts"]),
                (json!({"mid": {"held": "<it>"}}), &any["posts"]),
            ] {
                let with = |it: &Value| serde_json::from_str::<Value>(&state.to_string().replace("\"<it>\"", &it.to_string())).unwrap();
                let kept = |who: &'static str, it: &Value| {
                    ask(&mateu, who, json!({"route": "", "serverSideType": holder, "actionId": "kept", "componentState": with(it)}))
                };
                for it in list(posts) {
                    let said = told(kept("staff", it).await);
                    assert!(said.contains("is-kept"), "{}: {state} with {it}: {said}", guard["guard"]);
                }
                assert!(told(kept("boss", &any["changes"]).await).contains("is-changed"), "{}: {state}", guard["guard"]);
            }
            let shown = |who: &'static str| ask(&mateu, who, json!({"route": "", "serverSideType": holder}));
            assert!(!told(shown("staff").await).contains("HUSH") && told(shown("boss").await).contains("HUSH-own"), "{}", guard["guard"]);
        }
        walked.push(guard["guard"].as_str().unwrap().to_string());
    }
    assert_eq!((walked.len(), unsupported), (16, 5), "{walked:?}");
}

#[test]
fn a_rule_that_does_nothing_or_too_much_is_said_when_it_starts() {
    let said = |files: &[(&str, &str)]| {
        let said = std::sync::Arc::new(std::sync::Mutex::new(vec![]));
        let (folder, lines) = (folder(files.iter().copied()), said.clone());
        Mateu::new().definitions(&folder).log(move |line| lines.lock().unwrap().push(line.to_string())).build().unwrap();
        std::fs::remove_dir_all(folder).unwrap();
        said.lock().unwrap().clone()
    };
    let lines = said(&[
        ("routes.yaml", "type: Routes\nroutes:\n  - {route: p, readOnlyUnless: boss, layout: page.yaml}\n"),
        ("page.yaml", "layout:\n  type: VerticalLayout\n  readOnlyUnless: boss\n  content: [{type: Text, text: hi}]\n"),
        ("acts.yaml", "layout: {type: Text, text: hi}\nactions:\n  - {id: go, disabledUnless: boss}\n"),
    ]);
    let mut locks: Vec<_> = lines.iter().filter(|l| l.contains("Write access: there")).filter_map(|l| l.split(" on a route").next()).collect();
    locks.sort();
    assert_eq!(locks, ["acts.yaml: 'disabledUnless'", "routes.yaml: 'readOnlyUnless'"], "{lines:?}");

    let page = "layout: {type: Text, text: hi, eyesOnly: {roles: [boss]}}\n";
    let lines = said(&[
        ("ignored.yml", page),
        ("read.yaml", page),
        ("named.yml", page),
        ("partials/part.yml", "- {type: Text, text: hi}\n"),
        ("more.yml", "type: Routes\nroutes:\n  - {route: n, layout: named.yml}\n"),
    ]);
    let ignored: Vec<_> = lines.iter().filter(|l| l.contains("is not read")).collect();
    assert_eq!(
        ignored,
        ["ignored.yml is not read, so the page and the rules in it do not count: page files end in .yaml. Rename it to ignored.yaml"],
        "{lines:?}"
    );
}

// What is saved. The rows have what the caller does not see or may not change.

thread_local!(static SAVED: RefCell<Vec<Value>> = RefCell::default());

macro_rules! kept {
    ($name:ident { $($extra:ident)* }) => {
        #[model]
        #[derive(Clone, serde::Serialize, serde::Deserialize)]
        #[serde(default)]
        struct $name {
            $($extra: String,)*
            open: String,
            #[field(eyes_only(roles = ["boss"]))]
            own: String,
            #[field(read_only_unless(roles = ["boss"]))]
            fixed: String,
        }
        impl Default for $name {
            fn default() -> Self {
                Self { $($extra: String::new(),)* open: String::new(), own: "own-new".into(), fixed: "fixed-new".into() }
            }
        }
    };
}
kept!(Part { id });
kept!(Line { more });
kept!(Bare {});

#[model]
#[derive(Clone, Default, serde::Serialize, serde::Deserialize)]
struct Middle {
    note: String,
    held: Option<Part>,
}
#[model]
#[derive(Clone, Default, serde::Serialize, serde::Deserialize)]
struct Group {
    id: String,
    many: Vec<Part>,
}
#[model]
#[derive(Clone, Default, serde::Serialize, serde::Deserialize)]
struct SavedRecord {
    id: String,
    name: String,
    held: Option<Part>,
    rows: Vec<Part>,
    mid: Option<Middle>,
    gone: Option<Part>,
    groups: Vec<Group>,
    table: Vec<Vec<Part>>,
}

fn made<T: serde::de::DeserializeOwned>(value: &Value) -> T {
    serde_json::from_value(value.clone()).unwrap()
}

macro_rules! store {
    ($(#[$look:meta])* $list:ident of $row:ident, $get:expr) => {
        $(#[$look])*
        #[derive(Default)]
        struct $list {}
        impl Crud for $list {
            type Row = $row;
            async fn fetch(&self, _: &str) -> Result<Vec<$row>, ActionError> {
                Ok(vec![$get])
            }
            async fn get(&self, id: &str) -> Result<Option<$row>, ActionError> {
                Ok((id == "1").then(|| $get))
            }
            async fn save(&self, one: $row) -> Result<(), ActionError> {
                SAVED.with_borrow_mut(|s| s.push(json!(one)));
                Ok(())
            }
            async fn delete(&self, _: &str) -> Result<(), ActionError> {
                Ok(())
            }
        }
    };
}
thread_local!(static ROWS: RefCell<Value> = const { RefCell::new(Value::Null) });

#[model]
#[derive(Clone, Default, serde::Serialize, serde::Deserialize)]
struct Document {
    id: String,
    lines: Vec<Line>,
}
#[model]
#[derive(Clone, Default, serde::Serialize, serde::Deserialize)]
struct BareDocument {
    id: String,
    lines: Vec<Bare>,
}
store!(#[ui("/saved")] Records of SavedRecord, made(&table("who-sees-what/places")["untouched"]["record"]));
store!(#[ui("/itself")] Parts of Part, made(&table("who-sees-what/places")["untouched"]["itself"]["record"]));
store!(#[ui("/lines")] Documents of Document, made(&json!({"id": "1", "lines": ROWS.with_borrow(Value::clone)})));
store!(#[ui("/bare-lines")] BareDocuments of BareDocument, made(&json!({"id": "1", "lines": ROWS.with_borrow(Value::clone)})));

fn stores() -> Mateu {
    Mateu::new().page::<Records>().page::<Parts>().page::<Documents>().page::<BareDocuments>().secret("s3cret").log(|_| {}).build().unwrap()
}

/// The state a form came with.
fn state_of(answer: &Value, has: &str) -> Value {
    fn walk<'v>(node: &'v Value, has: &str) -> Option<&'v Value> {
        let own = ["initialData", "state"].into_iter().map(|key| &node[key]).find(|held| held.get(has).is_some());
        own.or_else(|| match node {
            Value::Array(items) => items.iter().find_map(|v| walk(v, has)),
            Value::Object(members) => members.values().find_map(|v| walk(v, has)),
            _ => None,
        })
    }
    walk(answer, has).unwrap_or_else(|| panic!("no state in {answer}")).clone()
}

async fn sent(mateu: &Mateu, role: &str, route: &str, action: &str, state: &Value) -> Option<Value> {
    ask(mateu, role, json!({"route": route, "consumedRoute": route, "actionId": action, "componentState": state})).await
}

/// What a save stores, and what it answers.
async fn save(mateu: &Mateu, role: &str, route: &str, state: &Value) -> (Vec<Value>, String) {
    SAVED.take();
    let answer = sent(mateu, role, route, "save", state).await;
    (SAVED.take(), brief(&answer))
}

fn at<'v>(root: &'v mut Value, path: &[Value]) -> &'v mut Value {
    path.iter().fold(root, |held, step| match step.as_u64() {
        Some(i) => &mut held[i as usize],
        None => &mut held[step.as_str().unwrap()],
    })
}

/// What a nested field edits travels under its own key too.
fn set_flat(level: &mut Value, path: &[Value], value: &Value) {
    for i in 1..=path.len() {
        let key = path[..i].iter().map(text).collect::<Vec<_>>().join("-");
        if level.get(&key).is_none() {
            continue;
        }
        if i == path.len() { level[&key] = value.clone() } else { set_flat(&mut level[&key], &path[i..], value) }
    }
}

fn text(value: &Value) -> String {
    value.as_str().map_or_else(|| value.to_string(), String::from)
}

#[tokio::test]
async fn whoever_saves_what_they_were_sent_loses_nothing_of_it() {
    let table = table("who-sees-what/places");
    let untouched = &table["untouched"];
    let mateu = stores();
    let mut walked = 0;
    for case in list(&untouched["cases"]) {
        // No form has other forms by key, nor lists of lists of them.
        if ["byKey", "table"].iter().any(|key| case["set"][0][0] == *key) {
            continue;
        }
        walked += 1;
        for role in ["staff", "boss"] {
            let answer = sent(&mateu, role, "/saved/1/edit", "", &json!({})).await.unwrap();
            assert_eq!(answer.to_string().contains("own-"), role == "boss", "{answer}");
            let mut state = state_of(&answer, "name");
            let mut expected = untouched["record"].clone();
            expected.as_object_mut().unwrap().remove("byKey");
            if let Some([path, order]) = case["order"].as_array().map(Vec::as_slice) {
                for root in [&mut state, &mut expected] {
                    let rows = at(root, list(path));
                    *rows = list(order).iter().map(|i| rows[i.as_u64().unwrap() as usize].clone()).collect();
                }
            }
            if let Some([path, row]) = case["add"].as_array().map(Vec::as_slice) {
                at(&mut state, list(path)).as_array_mut().unwrap().push(row.clone());
                let stored = if role == "boss" { row.clone() } else { extended(row, &untouched["fresh"]) };
                at(&mut expected, list(path)).as_array_mut().unwrap().push(stored);
            }
            if let Some([path, value]) = case["set"].as_array().map(Vec::as_slice) {
                *at(&mut state, list(path)) = value.clone();
                *at(&mut expected, list(path)) = value.clone();
                set_flat(&mut state, list(path), value);
            }
            let (saved, answer) = save(&mateu, role, "/saved/1/edit", &state).await;
            assert_eq!(saved, [expected], "{} by {role}: {answer}", case["case"]);
        }
    }
    assert_eq!(walked, 10);
}

#[tokio::test]
async fn a_row_with_no_id_is_told_by_what_the_caller_sees_of_it() {
    let table = table("who-sees-what/places");
    let mateu = stores();
    let (mut walked, no_id) = (0, &table["untouched"]["noId"]);
    for run in list(&no_id["runs"]) {
        walked += 1;
        ROWS.set(no_id["rows"].clone());
        for role in ["staff", "boss"] {
            let mut state = state_of(&sent(&mateu, role, "/bare-lines/1/edit", "", &json!({})).await.unwrap(), "lines");
            let changed = |drawn: &Value| list(&run["rows"]).iter().map(|r| extended(&drawn[r[0].as_u64().unwrap() as usize], &r[1])).collect::<Vec<_>>();
            state["lines"] = changed(&state["lines"]).into();
            let (saved, answer) = save(&mateu, role, "/bare-lines/1/edit", &state).await;
            if run["refused"] == true && role == "staff" {
                assert!(saved.is_empty() && answer.contains("can't be told apart"), "{}: {saved:?} {answer}", run["case"]);
            } else {
                assert_eq!(saved, [json!({"id": "1", "lines": changed(&no_id["rows"])})], "{} by {role}: {answer}", run["case"]);
            }
        }
    }
    let rows = &table["rows"];
    for case in list(&rows["cases"]) {
        walked += 1;
        ROWS.set(rows[if case["twins"] == true { "twins" } else { case["twins"].as_str().unwrap_or("stored") }].clone());
        for role in ["staff", "boss"] {
            let (saved, answer) = save(&mateu, role, "/lines/1/edit", &json!({"id": "1", "lines": case["posted"]})).await;
            if role == "staff" && case["refused"] == true {
                assert!(saved.is_empty() && answer.contains(rows["message"].as_str().unwrap()), "{}: {saved:?} {answer}", case["case"]);
                continue;
            }
            assert_eq!(saved.len(), 1, "{} by {role}: {answer}", case["case"]);
            let lines = list(&saved[0]["lines"]);
            if role == "staff" {
                let said: Vec<_> = lines.iter().map(|r| format!("{}/{}/{}", text(&r["open"]), text(&r["own"]), text(&r["fixed"]))).collect();
                assert_eq!(json!(said), case["saved"], "{}", case["case"]);
            } else {
                for (line, posted) in lines.iter().zip(list(&case["posted"])) {
                    assert!(line["open"] == posted["open"] && (posted["own"].is_null() || line["own"] == posted["own"]), "{}: {saved:?}", case["case"]);
                }
            }
        }
    }
    assert_eq!(walked, 36);
}

/// Of `itself`, `save-and-next` and `update-row` are for lists this backend does not have, as TypeScript.
#[tokio::test]
async fn the_record_of_a_list_keeps_what_is_not_the_callers() {
    let table = table("who-sees-what/places");
    let (itself, fresh) = (&table["untouched"]["itself"]["record"], &table["untouched"]["fresh"]);
    let mateu = stores();
    let state = extended(itself, &json!({"open": "changed", "own": "forged", "fixed": "forged"}));
    for (route, id, kept) in [("/itself/1/edit", "1", itself), ("/itself/new", "2", fresh)] {
        for role in ["staff", "boss"] {
            let state = extended(&state, &json!({"id": id}));
            let (saved, answer) = save(&mateu, role, route, &state).await;
            let expected = if role == "boss" { state } else { extended(&state, &json!({"own": kept["own"], "fixed": kept["fixed"]})) };
            // A new record gives itself its id: the form has it for nobody.
            let of = |v: &Value| ["open", "own", "fixed"].map(|k| v[k].clone());
            assert_eq!(saved.iter().map(of).collect::<Vec<_>>(), [of(&expected)], "{route} by {role}: {answer}");
        }
    }
    // Nobody finds a row by what it does not show them.
    for (state, role, found) in [(json!({"searchText": "own-1"}), "staff", false), (json!({"searchText": "own-1"}), "boss", true)] {
        let answer = sent(&mateu, role, "/itself", "search", &state).await.unwrap().to_string();
        assert_eq!(answer.contains(r#""open":"o1""#), found, "{role}: {answer}");
    }
}

#[model]
struct LocatedPage {
    open: String,
    #[field(read_only_unless(roles = ["boss"]))]
    parent: String,
    #[field(read_only_unless(roles = ["boss"]))]
    fixed: String,
    #[field(read_only_unless(roles = ["boss"]))]
    memo: String,
}
impl Default for LocatedPage {
    fn default() -> Self {
        Self { open: String::new(), parent: String::new(), fixed: "server".into(), memo: String::new() }
    }
}
#[actions]
impl LocatedPage {
    #[button("Store")]
    fn store(&self) -> Message {
        Message::info(format!("stored parent={}; fixed={}; memo={}.", self.parent, self.fixed, self.memo))
    }
}

#[model]
struct OpenPage {
    open: String,
    parent: String,
    fixed: String,
    memo: String,
}
impl Default for OpenPage {
    fn default() -> Self {
        Self { open: String::new(), parent: String::new(), fixed: "server".into(), memo: String::new() }
    }
}
#[actions]
impl OpenPage {
    #[button("Store")]
    fn store(&self) -> Message {
        Message::info(format!("stored parent={}; fixed={}; memo={}.", self.parent, self.fixed, self.memo))
    }
}

macro_rules! numbered {
    ($list:ident, $page:ident, $kind:ty, $declared:expr) => {
        #[ui("/located-orders-of")]
        #[derive(Default)]
        struct $list {
            num: $kind,
        }
        impl Crud for $list {
            type Row = Order;
            async fn fetch(&self, _: &str) -> Result<Vec<Order>, ActionError> {
                Ok(vec![Order { id: "1".into(), name: format!("row of {}", text(&json!(self.num))) }])
            }
            async fn get(&self, _: &str) -> Result<Option<Order>, ActionError> {
                Ok(None)
            }
            async fn save(&self, _: Order) -> Result<(), ActionError> {
                Ok(())
            }
            async fn delete(&self, _: &str) -> Result<(), ActionError> {
                Ok(())
            }
        }
        #[model]
        struct $page {
            #[field(read_only_unless(roles = ["boss"]))]
            num: $kind,
            #[field(subresource)]
            orders: $list,
        }
        impl Default for $page {
            fn default() -> Self {
                Self { num: $declared, orders: Default::default() }
            }
        }
        #[actions]
        impl $page {
            #[button("Store")]
            fn store(&self) -> Message {
                Message::info(format!("stored num={}.", text(&json!(self.num))))
            }
        }
    };
}
#[model]
#[derive(Default)]
struct Order {
    id: String,
    name: String,
}
numbered!(OrdersOfNull, NullPage, Option<i64>, None);
numbered!(OrdersOfText, TextPage, String, String::new());
numbered!(OrdersOfZero, ZeroPage, i64, 0);
numbered!(OrdersOfFive, FivePage, i64, 5);

#[tokio::test]
async fn a_locked_field_does_not_take_its_value_from_the_address() {
    let table = table("who-sees-what/places");
    let address = &table["address"];
    let mateu = with_files(Mateu::new().page::<LocatedPage>(), files_of(&json!({"files": address["code"]}), &[("{page}", "LocatedPage")])).unwrap();
    let in_a_file = with_files(Mateu::new().page::<LocatedPage>(), files_of(address, &[("{page}", "LocatedPage")])).unwrap();
    // Locked in the code only for whoever is no boss, as in the file: `OpenPage` has no gate of its own.
    let open = with_files(Mateu::new().page::<OpenPage>(), files_of(address, &[("{page}", "OpenPage")])).unwrap();
    for route in list(&address["asks"]) {
        for (role, says) in [("staff", &address["stored"]), ("boss", &address["changed"])] {
            for mateu in [&mateu, &in_a_file, &open] {
                let answer = sent(mateu, role, route.as_str().unwrap(), "store", &address["state"]).await;
                assert!(answer.as_ref().is_some_and(|a| a.to_string().contains(says.as_str().unwrap())), "{route} by {role}: {}", brief(&answer));
            }
        }
    }
    let lists = &address["lists"];
    let routes = lists["files"]["routes.yaml"].as_str().unwrap();
    let mut seen = vec![];
    let apps = [
        ("NullPage", "OrdersOfNull", "7", "null", Mateu::new().page::<NullPage>().page::<OrdersOfNull>()),
        ("TextPage", "OrdersOfText", "7", "", Mateu::new().page::<TextPage>().page::<OrdersOfText>()),
        ("ZeroPage", "OrdersOfZero", "7", "0", Mateu::new().page::<ZeroPage>().page::<OrdersOfZero>()),
        ("FivePage", "OrdersOfFive", "5", "5", Mateu::new().page::<FivePage>().page::<OrdersOfFive>()),
    ];
    for (page, list_name, about, declared, app) in apps {
        let mateu = with_files(app, [("routes.yaml", routes.replace("{page}", page))]).unwrap();
        for route in list(&lists["asks"]).iter().chain([&lists["open"]]) {
            let route = route.as_str().unwrap();
            let opened = sent(&mateu, "staff", route, "", &json!({})).await.unwrap();
            let (at, state) = island(&opened, list_name).expect("the list");
            let rows = ask(
                &mateu,
                "staff",
                json!({"route": at, "consumedRoute": "_empty", "serverSideType": list_name, "actionId": "search", "componentState": state}),
            )
            .await;
            let stored = sent(&mateu, "staff", route, "store", &json!({"num": "9"})).await;
            let open = lists["open"] == route;
            let (row, num) = (format!("row of {about}\""), format!("stored num={}.", if open { declared } else { about }));
            if !(open || rows.as_ref().is_some_and(|a| a.to_string().contains(&row))) || !stored.as_ref().is_some_and(|a| a.to_string().contains(&num)) {
                seen.push(format!("{page} at {route}: {} | {}", brief(&rows), brief(&stored)));
            }
        }
    }
    assert!(seen.is_empty(), "{}", seen.join("\n"));
}

#[model]
#[derive(Default)]
struct Named {
    #[field(eyes_only(roles = ["boss"]))]
    own: String,
}
impl std::fmt::Display for Named {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "Named n7")
    }
}

macro_rules! wizard {
    ($name:ident, $(#[$look:meta])*) => {
        $(#[$look])*
        struct $name {
            #[field(step = 1)]
            name: String,
            #[field(step = 1, eyes_only(roles = ["boss"]))]
            mark: String,
            #[field(step = 1)]
            held: Part,
            #[field(step = 1)]
            named: Named,
            #[field(step = 2)]
            more: String,
            #[field(step = 3)]
            thanks: String,
        }
        impl Default for $name {
            fn default() -> Self {
                let held = Part { id: "7".into(), open: "o7".into(), own: "own-7".into(), fixed: "fixed-7".into() };
                Self { name: "one".into(), mark: "mark-7".into(), held, named: Named { own: "own-7".into() }, more: "more".into(), thanks: "thanks".into() }
            }
        }
        impl Wizard for $name {}
        #[actions]
        impl $name {
            #[wizard_completion("Finish")]
            fn finish(&mut self) -> Message {
                Message::info(format!("finished {}|{}/{}/{}.", self.mark, self.held.open, self.held.own, self.held.fixed))
            }
        }
    };
}
wizard!(StepsWizard, #[ui("/w-steps", wizard)]);
wizard!(SoFarWizard, #[ui("/w-so-far", wizard(layout = "accumulative"))]);

#[tokio::test]
async fn a_wizard_keeps_what_the_caller_does_not_see() {
    let table = table("who-sees-what/places");
    let mateu = Mateu::new().page::<StepsWizard>().page::<SoFarWizard>().secret("s3cret").log(|_| {}).build().unwrap();
    let say = |state: &mut Value, name: &str, value: &str| {
        for at in ["held", "named"] {
            if state[at].is_object() {
                state[at][name] = value.into();
            }
        }
        state[format!("held-{name}")] = value.into();
        if name == "own" {
            state["mark"] = value.into();
        }
    };
    let mut walked = 0;
    for route in ["/w-steps", "/w-so-far"] {
        for role in ["staff", "boss"] {
            for case in list(&table["wizard"]["cases"]).iter().filter(|c| role == "staff" || c["forged"].is_null()) {
                walked += 1;
                let mut answer = sent(&mateu, role, route, "", &json!({})).await.unwrap();
                let mut state = state_of(&answer, "__step");
                if let Some(value) = case["changes"].as_str() {
                    say(&mut state, "open", value);
                }
                for action in list(&case["walk"]) {
                    if role == "staff" {
                        for hidden in list(&table["wizard"]["hidden"]) {
                            assert!(!answer.to_string().contains(hidden.as_str().unwrap()), "{route}, {}: {hidden} before {action}: {answer}", case["case"]);
                        }
                    }
                    if case["forged"] == true {
                        ["own", "fixed"].into_iter().for_each(|name| say(&mut state, name, "forged"));
                    }
                    answer = sent(&mateu, role, route, action.as_str().unwrap(), &state).await.unwrap();
                    if action != "finish" {
                        state = state_of(&answer, "__step");
                    }
                    if route == "/w-so-far" && action == "next" {
                        let said = answer.to_string();
                        assert!(said.contains("Named n7") && (role == "staff" || said.contains("mark-7")), "{role}: {said}");
                    }
                }
                let said = &answer["messages"][0]["text"];
                assert_eq!(said, &json!(format!("finished {}.", text(&case["finished"]))), "{route} by {role}: {}", case["case"]);
            }
        }
    }
    assert_eq!(walked, 14);
}
