//! `who-sees-what/{ways,parts,two-lists,opening}.json`, as `ways.test.ts`, `partsOfAList.test.ts`,
//! `partsOfTwoLists.test.ts` and `openingAPart.test.ts`: who gets what from a list, by what closes it.
//!
//! Two things are stricter here than in the other backends, so what their tables call "the same" can be "nothing":
//!
//! - The class of a record, of its filters or of anything inside them opens nothing by its name, for nobody: a form in
//!   a list names the list. So each request for a record is sent as its form sends it.
//! - A list that a page embeds is only for who may open that page and see that field.
//!
//! A list that only the menu of an app shows has no address, and nobody opens it (`addresses.rs`).

use crate::support::*;
use mateu::definitions::Fetched;
use mateu::prelude::*;
use mateu::{Mateu, MateuBuilder};
use serde_json::{Value, json};

#[model]
#[derive(Default)]
struct WayExtra {
    note: String,
}
#[actions]
impl WayExtra {
    #[button("Accept")]
    fn accept(&self) {
        did("accept");
    }
}

#[model]
#[derive(Default)]
struct WayRecord {
    id: String,
    name: String,
    #[field(rest_options(url = "http://source/countries", proxy = true))]
    country: String,
    #[field(rest_options(url = "http://source/rooms/${state.id}", proxy = true))]
    room: String,
    extra: WayExtra,
}

fn seven(id: &str) -> Option<WayRecord> {
    (id == "7").then(|| WayRecord { id: "7".into(), name: "SEVEN".into(), ..WayRecord::default() })
}

macro_rules! rows {
    ($(#[$look:meta])* $list:ident) => {
        $(#[$look])*
        #[derive(Default)]
        struct $list {}
        impl Crud for $list {
            type Row = WayRecord;
            async fn fetch(&self, _: &str) -> Result<Vec<WayRecord>, ActionError> {
                Ok(seven("7").into_iter().collect())
            }
            async fn get(&self, id: &str) -> Result<Option<WayRecord>, ActionError> {
                Ok(seven(id))
            }
            async fn save(&self, one: WayRecord) -> Result<(), ActionError> {
                did(format!("save {}", one.id));
                Ok(())
            }
            async fn delete(&self, id: &str) -> Result<(), ActionError> {
                did(format!("delete {id}"));
                Ok(())
            }
        }
    };
}
rows!(
    #[ui("/way")]
    OwnList
);
rows!(
    #[ui("/way", eyes_only(roles = ["boss"]))]
    RoleList
);
rows!(
    #[ui("/way-other")]
    OtherList
);
rows!(
    #[model]
    HeldList
);

#[ui("/way-mine")]
#[derive(Default)]
struct WayMine {
    mine: WayRecord,
}
#[ui("/way-mine")]
#[derive(Default)]
struct WayMineForTheBoss {
    #[field(eyes_only(roles = ["boss"]))]
    mine: WayRecord,
}

#[ui("/way")]
#[derive(Default)]
struct WayPage {
    #[field(subresource)]
    rows: HeldList,
}
#[ui("/way", eyes_only(roles = ["boss"]))]
#[derive(Default)]
struct WayPageForTheBoss {
    #[field(subresource)]
    rows: HeldList,
}
#[ui("/way")]
#[derive(Default)]
struct WayFieldForTheBoss {
    #[field(subresource, eyes_only(roles = ["boss"]))]
    rows: HeldList,
}

#[ui("/way-anyone")]
#[derive(Default)]
struct WayAnyone {
    name: String,
}

struct Way {
    app: MateuBuilder,
    list: &'static str,
    own: &'static str,
    closed: &'static str,
    /// The table says "the same", and here it is nothing.
    stricter: bool,
}

fn way(name: &str) -> Option<Way> {
    let app = Mateu::new().page::<WayAnyone>().fetcher(|call| {
        did(format!("called {}", call.url));
        async { Ok(Fetched { status: 200, body: r#"[{"value": "SEVEN", "label": "SEVEN"}]"#.into() }) }
    });
    let own = |app: MateuBuilder, list, closed| Some(Way { app, list, own: "/way", closed, stricter: false });
    let held = |app: MateuBuilder, own, closed, stricter| Some(Way { app, list: "HeldList", own, closed, stricter });
    const HELD: &str = "/_subresource/WayPage/rows";
    match name {
        "open" => own(app.page::<OwnList>(), "OwnList", ""),
        "address" => own(app.page::<OwnList>(), "OwnList", "way"),
        "record address" => own(app.page::<OwnList>(), "OwnList", "way/:id"),
        "role" => own(app.page::<RoleList>(), "RoleList", ""),
        "role, and an open page shows its record" => own(app.page::<RoleList>().page::<WayMine>(), "RoleList", ""),
        "role, and a field for that role shows its record" => own(app.page::<RoleList>().page::<WayMineForTheBoss>(), "RoleList", ""),
        "role, and an open list has its records" => own(app.page::<RoleList>().page::<OtherList>(), "RoleList", ""),
        "role of the page" => held(app.page::<WayPageForTheBoss>(), "/_subresource/WayPageForTheBoss/rows", "", true),
        "address of the page" => held(app.page::<WayPage>(), HELD, "way", true),
        "address of the page, and one of its own for the list" => held(
            app.page::<WayPage>()
                .route(mateu::Route::to::<HeldList>("way-list").eyes_only(mateu::meta::Gate { roles: vec!["boss".into()], ..Default::default() })),
            HELD,
            "way",
            false,
        ),
        "role of the field" => held(app.page::<WayFieldForTheBoss>(), "/_subresource/WayFieldForTheBoss/rows", "", true),
        _ => None,
    }
}

const ASKED: [(&str, &str, &str); 5] = [
    ("nested button", "nested-form-action-extra-accept", ""),
    ("options", "__restfetch__", "country"),
    ("options by the list", "__restfetch__", "room"),
    ("rows", "search", ""),
    ("delete", "delete", ""),
];

async fn asked(mateu: &Mateu, list: &str, route: &str, (_, action, field): (&str, &str, &str), role: &str) -> String {
    done();
    let record = json!({"id": "7", "name": "X"});
    let state = if action == "delete" {
        json!({"crud_selected_items": [record]})
    } else if action == "search" {
        json!({})
    } else {
        record
    };
    let body = json!({
        "route": route, "consumedRoute": route, "serverSideType": list, "actionId": action, "componentState": state,
        "parameters": {"_sourceKind": "options", "_sourceId": field},
    });
    let answer = ask(mateu, role, body).await.unwrap_or_default().to_string();
    let did = done().join(",");
    if did.is_empty() && !answer.contains("SEVEN") { "nothing".into() } else { format!("{did} {}", answer.contains("SEVEN")) }
}

#[tokio::test]
async fn what_closes_a_list_says_who_gets_what_from_it() {
    let table = table("who-sees-what/ways");
    let (mut walked, mut left, mut wrong) = (0, vec![], vec![]);
    for (name, says) in table["typescript"].as_object().unwrap() {
        let Some(way) = way(name) else {
            left.push(name.as_str());
            continue;
        };
        let closed = if way.closed.is_empty() { "none" } else { way.closed };
        let mateu = with_files(way.app, [("routes.yaml", format!("type: Routes\nroutes:\n  - {{route: '{closed}', access: {{roles: [boss]}}}}\n"))]).unwrap();
        for request in ASKED {
            // A list with no address of its own is only where its page has it.
            let routes: &[&str] = if way.list == "HeldList" { &[way.own] } else { &[way.own, "", "/way-anyone"] };
            for route in routes {
                walked += 1;
                let of_the_record = ["nested button", "options"].contains(&request.0);
                let line = if of_the_record { &says["options by the list"] } else { &says[request.0] };
                let expected = line.as_str().or(says["rest"].as_str()).unwrap();
                let boss = asked(&mateu, way.list, route, request, "boss").await;
                let staff = asked(&mateu, way.list, route, request, "staff").await;
                let right = if expected == "the same" && !way.stricter { staff == boss } else { staff == "nothing" };
                if boss == "nothing" || !right {
                    wrong.push(format!("{name}: {} at '{route}': {expected}: boss {boss}, staff {staff}", request.0));
                }
                // Its record's class opens nothing, for nobody.
                for role in ["boss", "staff"] {
                    assert_eq!(asked(&mateu, "WayRecord", "/way-anyone", request, role).await, "nothing", "{name}: {} by {role}", request.0);
                }
            }
        }
    }
    assert!(wrong.is_empty(), "{} of {walked}\n{}", wrong.len(), wrong.join("\n"));
    assert_eq!(left, ["role of the app", "address of the app", "role of the menu entry"]);
    assert_eq!(walked, 125);
}
