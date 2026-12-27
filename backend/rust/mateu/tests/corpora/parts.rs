//! `who-sees-what/{parts,two-lists,opening}.json`, as `partsOfAList.test.ts`, `partsOfTwoLists.test.ts` and
//! `openingAPart.test.ts`: what a list or a page has inside goes with it.
//!
//! Here no part is opened by the name of its class, by anybody, so "the same" is what is given by the way its form has:
//! the list for what is in a record, the seal of the record for a list inside it, and the page for a nested form. Its
//! list may be closed at some addresses only, and then its parts are given at the others.

use crate::support::*;
use mateu::Mateu;
use mateu::definitions::Fetched;
use mateu::prelude::*;
use serde_json::{Value, json};

macro_rules! piece {
    ($name:ident $field:ident $url:literal $({ $($more:tt)* })?) => {
        #[model]
        #[derive(Default)]
        struct $name {
            id: String,
            #[field(rest_options(url = $url, proxy = true))]
            $field: String,
            $($($more)*)?
        }
        #[actions]
        impl $name {
            #[button("Ring")]
            fn ring(&self) {
                did(stringify!($name));
            }
        }
    };
}
piece!(PartsDeep deep_country "http://source/deep");
piece!(PartsPart part_country "http://source/part" { deep: PartsDeep, });
piece!(PartsShared shared_country "http://source/shared");
piece!(PartsDetail country "http://source/detail" { part: PartsPart, shared: PartsShared, #[field(subresource)] inner: PartsInner, #[field(subresource)] usual: PartsUsual, });
piece!(PartsEditor editor_country "http://source/editor");
piece!(PartsForm form_country "http://source/form");
piece!(PartsRow row_country "http://source/row");
piece!(PartsFilters filters_country "http://source/filters");
piece!(PartsInnerRow inner_country "http://source/inner");

macro_rules! listing {
    ($(#[$look:meta])* $list:ident) => {
        $(#[$look])*
        #[derive(Default)]
        struct $list {}
        impl List for $list {
            type Row = PartsInnerRow;
            type Filters = NoFilters;
            async fn search(&self, _: Query<NoFilters>) -> Result<Found<PartsInnerRow>, ActionError> {
                Ok(vec![PartsInnerRow { id: "7".into(), inner_country: "SEVEN".into() }].into())
            }
        }
    };
}
listing!(
    #[model]
    PartsInner
);
listing!(
    #[model]
    PartsUsual
);

macro_rules! whole {
    ($(#[$look:meta])* $list:ident) => {
        $(#[$look])*
        #[derive(Default)]
        struct $list {}
        impl List for $list {
            type Row = PartsRow;
            type Filters = PartsFilters;
            async fn search(&self, _: Query<PartsFilters>) -> Result<Found<PartsRow>, ActionError> {
                Ok(vec![PartsRow::default()].into())
            }
        }
        impl Navigable for $list {
            type Detail = PartsDetail;
            async fn view(&self, id: &str) -> Result<Option<PartsDetail>, ActionError> {
                Ok(Some(PartsDetail { id: id.into(), ..Default::default() }))
            }
        }
        impl Editable for $list {
            type Editor = PartsEditor;
            async fn edit(&self, id: &str) -> Result<Option<PartsEditor>, ActionError> {
                Ok(Some(PartsEditor { id: id.into(), ..Default::default() }))
            }
            async fn save(&self, _: PartsEditor) -> Result<Option<String>, ActionError> {
                Ok(None)
            }
        }
        impl Creatable for $list {
            type Form = PartsForm;
            async fn creation_form(&self) -> Result<PartsForm, ActionError> {
                Ok(PartsForm::default())
            }
            async fn create(&self, _: PartsForm) -> Result<(), ActionError> {
                Ok(())
            }
        }
    };
}
whole!(
    #[ui("/parts-list")]
    PartsList
);
whole!(
    #[ui("/parts-list", eyes_only(roles = ["boss"]))]
    PartsListForTheBoss
);
whole!(
    #[ui("/parts-second")]
    PartsSecond
);
whole!(
    #[ui("/parts-second", eyes_only(roles = ["boss"]))]
    PartsSecondForTheBoss
);

#[ui("/parts-anyone")]
#[derive(Default)]
struct PartsAnyone {
    shared: PartsShared,
    #[field(subresource)]
    usual: PartsUsual,
}

/// A lazy tab asks for its form on its own.
#[ui("/parts-page")]
#[derive(Default)]
struct PartsPage {
    lazy: PartsPart,
    #[field(eyes_only(roles = ["boss"]))]
    own: PartsShared,
}

fn server(first_role: bool, closed: &[String], second: Option<bool>) -> Mateu {
    let mut app = Mateu::new()
        .page::<PartsAnyone>()
        .page::<PartsPage>()
        .fetcher(|_| async { Ok(Fetched { status: 200, body: r#"[{"value": "SEVEN", "label": "SEVEN"}]"#.into() }) });
    app = if first_role { app.page::<PartsListForTheBoss>() } else { app.page::<PartsList>() };
    app = match second {
        Some(true) => app.page::<PartsSecondForTheBoss>(),
        Some(false) => app.page::<PartsSecond>(),
        None => app,
    };
    let closed: String = closed.iter().map(|at| format!("  - {{route: '{at}', access: {{roles: [boss]}}}}\n")).collect();
    with_files(app, [("routes.yaml", format!("type: Routes\nroutes:\n  - {{route: none, access: {{roles: [boss]}}}}\n{closed}"))]).unwrap()
}

/// The parts, where the form of each is, the options it asks for and its button.
/// The class of the rows has nothing to ask: a row is only shown.
const PARTS: [(&str, &str, &str, &str); 7] = [
    ("detail", "/7", "country", "ring"),
    ("part", "/7", "", "nested-form-action-part-ring"),
    ("deep", "/7", "", "nested-form-action-part-deep-ring"),
    ("shared", "/7", "", "nested-form-action-shared-ring"),
    ("editor", "/7/edit", "editorCountry", "ring"),
    ("form", "/new", "formCountry", "ring"),
    ("filters", "", "filtersCountry", ""),
];

async fn given(mateu: &Mateu, list: &str, base: &str, (_, at, field, button): (&str, &str, &str, &str), role: &str) -> String {
    let send = |action: &'static str, button: &str| {
        let action = if action.is_empty() { button.to_string() } else { action.into() };
        json!({"route": format!("{base}{at}"), "consumedRoute": "_empty", "serverSideType": list, "actionId": action, "componentState": {"id": "7"}, "parameters": {"_sourceKind": "options", "_sourceId": field}})
    };
    done();
    let options = !field.is_empty() && ask(mateu, role, send("__restfetch__", "")).await.is_some_and(|a| a.to_string().contains("SEVEN"));
    if !button.is_empty() {
        ask(mateu, role, send("", button)).await;
    }
    match (options, done().is_empty()) {
        (false, true) => "nothing".into(),
        (options, silent) => format!("options {options}, button {}", !silent),
    }
}

/// The rows of a list inside a record, asked with the seal of the record.
async fn rows_inside(mateu: &Mateu, list: &str, base: &str, inner: &str, role: &str) -> bool {
    let opened = ask(mateu, role, json!({"route": format!("{base}/7"), "consumedRoute": "_empty", "serverSideType": list})).await;
    let Some((at, state)) = opened.as_ref().and_then(|page| island(page, inner)) else { return false };
    let search = json!({"route": at, "consumedRoute": "_empty", "serverSideType": inner, "actionId": "search", "componentState": state});
    ask(mateu, role, search).await.is_some_and(|a| a.to_string().contains("SEVEN"))
}

const NAMES: [&str; 9] = ["PartsDetail", "PartsPart", "PartsDeep", "PartsShared", "PartsEditor", "PartsForm", "PartsRow", "PartsFilters", "PartsInnerRow"];

/// No part goes by its name, and no list inside a record without the seal of the record.
async fn nothing_by_its_name(mateu: &Mateu) {
    for role in ["boss", "staff"] {
        for name in NAMES {
            for route in ["", "/parts-anyone", "/7", "/_level/PartsDetail/part"] {
                for action in ["", "ring", "search", "__restfetch__"] {
                    done();
                    let answer = ask(mateu, role, json!({"route": route, "consumedRoute": "_empty", "serverSideType": name, "actionId": action, "componentState": {"id": "7"}, "parameters": {"_sourceKind": "options", "_sourceId": "country"}})).await;
                    let said = answer.unwrap_or_default().to_string();
                    assert!(done().is_empty() && !said.contains("SEVEN"), "{name} at '{route}', {action}, by {role}: {said}");
                }
            }
        }
        for inner in ["PartsInner", "PartsUsual"] {
            let body = json!({"route": format!("/_subresource/PartsDetail/{}", if inner == "PartsInner" { "inner" } else { "usual" }), "serverSideType": inner, "actionId": "search"});
            assert!(ask(mateu, role, body).await.is_none(), "{inner} by {role}");
        }
    }
}

#[tokio::test]
async fn what_a_list_declares_goes_with_it() {
    let table = table("who-sees-what/parts");
    let mut wrong = vec![];
    for (closed, says) in table["closed by"].as_object().unwrap() {
        let at: &[String] = match closed.as_str() {
            "address" => &["parts-list".into()],
            "record address" => &["parts-list/:id".into()],
            "address for a new one" => &["parts-list/new".into()],
            _ => &[],
        };
        let role = closed == "role";
        let mateu = server(role, at, None);
        let list = if role { "PartsListForTheBoss" } else { "PartsList" };
        nothing_by_its_name(&mateu).await;
        for part in PARTS {
            // The page everybody may open has it too, and there it is given.
            let expected = if part.0 == "shared" { &says["rest"] } else { says.get(part.0).unwrap_or(&says["rest"]) };
            // The form for a new record is where new ones are made, and that is what is closed.
            let same = expected == "the same" && !(part.0 == "form" && closed == "address for a new one");
            let (boss, staff) = (given(&mateu, list, "/parts-list", part, "boss").await, given(&mateu, list, "/parts-list", part, "staff").await);
            if boss == "nothing" || staff != if same { boss.as_str() } else { "nothing" } {
                wrong.push(format!("{closed}: {}: boss {boss}, staff {staff}", part.0));
            }
        }
        for inner in ["PartsInner", "PartsUsual"] {
            let (boss, staff) = (rows_inside(&mateu, list, "/parts-list", inner, "boss").await, rows_inside(&mateu, list, "/parts-list", inner, "staff").await);
            if !boss || staff != (says["rest"] == "the same") {
                wrong.push(format!("{closed}: {inner}: boss {boss}, staff {staff}"));
            }
        }
        // In the open page, whatever the list is.
        let shared = json!({"route": "/parts-anyone", "actionId": "nested-form-action-shared-ring"});
        done();
        ask(&mateu, "staff", shared).await;
        assert_eq!(done(), ["PartsShared"], "{closed}");
        let page = ask(&mateu, "staff", json!({"route": "/parts-anyone"})).await.unwrap();
        let (at, state) = island(&page, "PartsUsual").unwrap();
        let rows = ask(&mateu, "staff", json!({"route": at, "serverSideType": "PartsUsual", "actionId": "search", "componentState": state})).await;
        assert!(rows.is_some_and(|a| a.to_string().contains("SEVEN")), "{closed}");
    }
    assert!(wrong.is_empty(), "{}", wrong.join("\n"));
}

#[tokio::test]
async fn a_part_of_two_lists_is_given_by_the_one_that_is_open() {
    let table = table("who-sees-what/two-lists");
    for first in list(&table["ways"]) {
        for second in list(&table["ways"]) {
            let at = |way: &Value, at: &str| match way.as_str() {
                Some("address") => vec![at.to_string()],
                Some("record address") => vec![format!("{at}/:id")],
                _ => vec![],
            };
            let closed = [at(first, "parts-list"), at(second, "parts-second")].concat();
            let mateu = server(first == "role", &closed, Some(second == "role"));
            let lists = [
                (first, "/parts-list", if first == "role" { "PartsListForTheBoss" } else { "PartsList" }),
                (second, "/parts-second", if second == "role" { "PartsSecondForTheBoss" } else { "PartsSecond" }),
            ];
            for role in ["boss", "staff"] {
                let (mut nested, mut inner) = (false, false);
                for (way, base, list) in lists {
                    let part = given(&mateu, list, base, PARTS[1], role).await != "nothing";
                    // Each by its own list, and no more than that.
                    assert_eq!(part, role == "boss" || way == "nothing", "{first}, {second}: {list} by {role}");
                    nested |= part;
                    inner |= rows_inside(&mateu, list, base, "PartsInner", role).await;
                }
                let line = if first == "nothing" || second == "nothing" { &table["one of them closed by nothing"] } else { &table["both closed"] };
                let expected = role == "boss" || line == "the same";
                assert_eq!((nested, inner), (expected, expected), "{first}, {second} by {role}");
            }
        }
    }
}

/// "Held by a closed page, and registered" is of the backends that open a registered form by its name.
#[tokio::test]
async fn what_a_page_holds_is_opened_through_it() {
    let table = table("who-sees-what/opening");
    let says = &table["typescript"];
    let open = |mateu: Mateu, role: &'static str, part: &'static str, class: &'static str| async move {
        let mut out = vec![];
        for action in [Value::Null, json!("")] {
            let body = json!({"route": format!("/_level/PartsPage/{part}"), "consumedRoute": "_empty", "serverSideType": class, "actionId": action, "componentState": {"id": "7"}});
            out.push(ask(&mateu, role, body).await.is_some_and(|a| a.to_string().contains("ountry")));
        }
        assert_eq!(out[0], out[1]);
        out[0]
    };
    let ways = [
        ("held by an open page", vec![], "lazy", "PartsPart"),
        ("held by a closed page", vec!["parts-page".to_string()], "lazy", "PartsPart"),
        ("held by a closed page, with a role of its own", vec!["parts-page".to_string()], "own", "PartsShared"),
    ];
    for (way, closed, part, class) in ways {
        let mateu = server(false, &closed, None);
        assert!(open(mateu.clone(), "boss", part, class).await, "{way}");
        assert_eq!(open(mateu, "staff", part, class).await, says[way] == "the same", "{way}");
    }
    assert!(!open(server(false, &[], None), "staff", "own", "PartsShared").await, "its field is for the boss");
}
