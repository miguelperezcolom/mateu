//! `who-sees-what/addresses.json`, as `addresses.test.ts`: the address of a record says who may open it, however it is
//! written and wherever the request names the record.
//!
//! What TypeScript leaves out (`notIn`) is left out here for the same reasons: lists that open their records in a
//! drawer, cells edited in the list, deletes that are undone, and the class of a record, which no request opens.

use crate::support::*;
use mateu::Mateu;
use mateu::prelude::*;
use serde_json::{Value, json};

#[model]
#[derive(Default)]
struct Extra {
    note: String,
}
#[actions]
impl Extra {
    #[button("Accept")]
    fn accept(&self) {
        did("accept");
    }
}

#[model]
#[derive(Default)]
struct Room {
    id: String,
    name: String,
    extra: Extra,
}

#[model]
#[derive(Default)]
struct ByHand {
    #[field(editable_only_when_creating)]
    id: String,
    name: String,
}

#[model]
#[derive(Default)]
struct Numbered {
    id: i64,
    name: String,
}

fn named(id: &str) -> Option<&'static str> {
    [("7", "SEVEN"), ("8", "EIGHT")].into_iter().find(|(i, _)| *i == id).map(|(_, name)| name)
}

fn room(id: &str) -> Option<Room> {
    Some(Room { id: id.into(), name: named(id)?.into(), ..Room::default() })
}

fn by_hand(id: &str) -> Option<ByHand> {
    Some(ByHand { id: id.into(), name: named(id)?.into() })
}

macro_rules! crud {
    ($(#[$look:meta])* $list:ident of $row:ident, $get:expr) => {
        $(#[$look])*
        #[derive(Default)]
        struct $list {}
        impl Crud for $list {
            type Row = $row;
            async fn fetch(&self, _: &str) -> Result<Vec<$row>, ActionError> {
                Ok(["7", "8"].into_iter().filter_map($get).collect())
            }
            async fn get(&self, id: &str) -> Result<Option<$row>, ActionError> {
                Ok($get(id))
            }
            async fn save(&self, one: $row) -> Result<(), ActionError> {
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
crud!(#[ui("/addressed")] AddressedRooms of Room, room);
crud!(#[model] AddressedNested of Room, room);
crud!(#[model] AddressedMounted of Room, room);
crud!(#[model] AddressedTwice of Room, room);
crud!(#[model] AddressedWithin of Room, room);
crud!(#[ui("/addressed-typed")] AddressedTyped of ByHand, by_hand);
crud!(#[ui("/addressed-loose")] AddressedLoose of ByHand, |id: &str| by_hand(id.trim().trim_start_matches(['+', '0'])));

#[actions]
impl AddressedRooms {
    #[list_toolbar_button("Mark")]
    fn mark(&self, rooms: Selected<Room>) {
        rooms.0.iter().for_each(|r| did(format!("mark {}", r.id)));
    }
    #[view_toolbar_button("Approve")]
    fn approve(&self, room: Opened<Room>) {
        did(format!("approve {}", room.id));
    }
}

/// The list that writes its own save and create.
#[ui("/addressed-hand")]
#[derive(Default)]
struct AddressedHand {}
impl List for AddressedHand {
    type Row = ByHand;
    type Filters = NoFilters;
    async fn search(&self, _: Query<NoFilters>) -> Result<Found<ByHand>, ActionError> {
        Ok(["7", "8"].into_iter().filter_map(by_hand).collect::<Vec<_>>().into())
    }
}
impl Navigable for AddressedHand {
    type Detail = ByHand;
    async fn view(&self, id: &str) -> Result<Option<ByHand>, ActionError> {
        Ok(by_hand(id))
    }
}
impl Editable for AddressedHand {
    type Editor = ByHand;
    async fn edit(&self, id: &str) -> Result<Option<ByHand>, ActionError> {
        Ok(by_hand(id))
    }
    async fn save(&self, one: ByHand) -> Result<Option<String>, ActionError> {
        did(format!("save {}", one.id));
        Ok(Some(one.id))
    }
}
impl Creatable for AddressedHand {
    type Form = ByHand;
    async fn creation_form(&self) -> Result<ByHand, ActionError> {
        Ok(ByHand::default())
    }
    async fn create(&self, one: ByHand) -> Result<(), ActionError> {
        did(format!("create {}", one.id));
        Ok(())
    }
}
impl Deletable for AddressedHand {
    async fn delete_all(&self, ids: &[String]) -> Result<(), ActionError> {
        ids.iter().for_each(|id| did(format!("delete {id}")));
        Ok(())
    }
}

fn numbered(id: &str) -> Option<Numbered> {
    let id = id.trim().parse().ok()?;
    Some(Numbered { id, name: named(&format!("{id}"))?.into() })
}

/// The list whose ids are numbers.
#[ui("/addressed-numbers")]
#[derive(Default)]
struct AddressedNumbered {}
impl List for AddressedNumbered {
    type Row = Numbered;
    type Filters = NoFilters;
    async fn search(&self, _: Query<NoFilters>) -> Result<Found<Numbered>, ActionError> {
        Ok(["7", "8"].into_iter().filter_map(numbered).collect::<Vec<_>>().into())
    }
}
impl Navigable for AddressedNumbered {
    type Detail = Numbered;
    async fn view(&self, id: &str) -> Result<Option<Numbered>, ActionError> {
        Ok(numbered(id))
    }
}
impl Editable for AddressedNumbered {
    type Editor = Numbered;
    async fn edit(&self, id: &str) -> Result<Option<Numbered>, ActionError> {
        Ok(numbered(id))
    }
    async fn save(&self, one: Numbered) -> Result<Option<String>, ActionError> {
        did(format!("save {}", one.id));
        Ok(None)
    }
}

#[ui("/addressed-page")]
#[derive(Default)]
struct AddressedPage {
    name: String,
    #[field(subresource)]
    rooms: AddressedWithin,
}

/// The page that only the routes file names.
#[model]
#[derive(Default)]
struct AddressedFolder {
    #[field(subresource)]
    rooms: AddressedWithin,
}

#[model]
#[derive(Default)]
struct House {
    #[field(subresource)]
    rooms: AddressedWithin,
}

/// The page whose items show the list.
#[ui("/addressed-street")]
#[derive(Default)]
struct AddressedStreet {
    houses: Vec<House>,
}

#[model]
#[derive(Default)]
struct Person {
    id: String,
    #[field(subresource)]
    rooms: AddressedWithin,
}

/// The list whose records show the list.
#[ui("/addressed-people")]
#[derive(Default)]
struct AddressedPeople {}
impl Crud for AddressedPeople {
    type Row = Person;
    async fn fetch(&self, _: &str) -> Result<Vec<Person>, ActionError> {
        Ok(vec![])
    }
    async fn get(&self, _: &str) -> Result<Option<Person>, ActionError> {
        Ok(None)
    }
    async fn save(&self, _: Person) -> Result<(), ActionError> {
        Ok(())
    }
    async fn delete(&self, _: &str) -> Result<(), ActionError> {
        Ok(())
    }
}

#[ui("/addressed-closed/7")]
#[derive(Default)]
struct AddressedClosed {
    name: String,
}

#[ui("/addressed-desk", app = "Desk")]
#[derive(Default)]
struct AddressedDesk {}

const LISTS: [(&str, &str, &str); 9] = [
    ("rooms", "/addressed", "AddressedRooms"),
    ("typed", "/addressed-typed", "AddressedTyped"),
    ("nested", "/addressed-guests/3/rooms", "AddressedNested"),
    ("mounted", "/addressed-shop/list", "AddressedMounted"),
    ("loose", "/addressed-loose", "AddressedLoose"),
    ("byhand", "/addressed-hand", "AddressedHand"),
    ("numbered", "/addressed-numbers", "AddressedNumbered"),
    ("twice", "/addressed-front/list", "AddressedTwice"),
    ("within", "/_subresource/AddressedPage/rooms", "AddressedWithin"),
];

/// The only address that asks for the role, by table.
const ALONE: [(&str, &str); 7] = [
    ("page", "addressed-closed/7"),
    ("unknown", "addressed-stays/7"),
    ("tied", "addressed-page/rooms/7"),
    ("below", "addressed-people/:id/rooms/7"),
    ("bound", "addressed-folders/:folder/rooms/:id"),
    ("deep", "addressed-street/houses/:house/rooms/:id"),
    ("served", "addressed-desk/addressed/:id"),
];

fn application(closed: &str) -> Mateu {
    let id = match closed {
        "one" => "7",
        "edit" => ":id/edit",
        "new" => "new",
        _ => ":id",
    };
    let gate = "access: {roles: [boss]}";
    let mut files = vec![];
    if let Some((_, alone)) = ALONE.iter().find(|(name, _)| *name == closed) {
        files.push((
            "routes.yaml",
            format!("type: Routes\nroutes:\n  - {{route: '{alone}', {gate}}}\n  - {{route: 'addressed-folders/:folder', viewModel: AddressedFolder}}\n"),
        ));
    } else {
        let lists = ["addressed", "addressed-typed", "addressed-loose", "addressed-hand", "addressed-numbers"];
        let mut routes: String = lists.map(|list| format!("  - {{route: '{list}/{id}', {gate}}}\n")).concat();
        routes += &["front", "back"].map(|at| format!("  - {{route: 'addressed-{at}/list', viewModel: AddressedTwice}}\n")).concat();
        routes += &format!("  - {{route: 'addressed-back/list/{id}', {gate}}}\n");
        routes += &format!(
            "  - {{route: 'addressed-guests/:guest/rooms', viewModel: AddressedNested}}\n  - {{route: 'addressed-guests/:guest/rooms/{id}', {gate}}}\n"
        );
        files.push(("routes.yaml", format!("type: Routes\nroutes:\n{routes}")));
        let shop = format!("  - {{route: list, viewModel: AddressedMounted}}\n  - {{route: 'list/{id}', {gate}}}\n");
        files.push(("shop/routes.yaml", format!("type: Routes\nbasePath: /addressed-shop\nroutes:\n{shop}")));
    }
    let pages = Mateu::new()
        .page::<AddressedRooms>()
        .page::<AddressedNested>()
        .page::<AddressedMounted>()
        .page::<AddressedTyped>()
        .page::<AddressedLoose>()
        .page::<AddressedHand>()
        .page::<AddressedNumbered>()
        .page::<AddressedTwice>()
        .page::<AddressedPage>()
        .page::<AddressedFolder>()
        .page::<AddressedStreet>()
        .page::<AddressedPeople>()
        .page::<AddressedClosed>()
        .page::<AddressedDesk>();
    with_files(pages, files).expect("sound screens")
}

#[derive(Debug, PartialEq)]
struct Got {
    refused: bool,
    shows: bool,
    did: String,
}

async fn got(mateu: &Mateu, case: &Value, role: &str, consumed: Option<Value>) -> Got {
    let (_, at, name) = LISTS.into_iter().find(|(key, ..)| case["list"] == *key).unwrap();
    done();
    let body = json!({
        "route": case.get("address").cloned().unwrap_or(at.into()), "consumedRoute": consumed.unwrap_or(at.into()), "serverSideType": name,
        "actionId": case["action"].as_str().unwrap_or_default(), "componentState": case["state"], "parameters": case["parameters"],
    });
    let answer = ask(mateu, role, body).await;
    let text = answer.as_ref().map(Value::to_string).unwrap_or_default();
    Got { refused: answer.is_none(), shows: text.contains("SEVEN") && !text.contains("EIGHT"), did: done().join(";") }
}

#[tokio::test]
async fn the_address_of_a_record_says_who_opens_it() {
    let table = table("who-sees-what/addresses");
    let (mut walked, mut wrong) = (0, vec![]);
    for closed in ["closed", "one", "edit", "new"].into_iter().chain(ALONE.map(|(name, _)| name)) {
        let mateu = application(closed);
        for case in list(&table[closed]).iter().filter(|c| !c["notIn"].as_array().is_some_and(|n| n.contains(&json!("typescript")))) {
            walked += 1;
            let boss = got(&mateu, case, "boss", None).await;
            let staff = got(&mateu, case, "staff", None).await;
            let mut says = |ok: bool, what: &str| {
                if !ok {
                    wrong.push(format!("{closed}: {}: {what}: boss {boss:?}, staff {staff:?}", case["name"]));
                }
            };
            let keeps = |got: &Got| !got.shows && !got.did.contains('7');
            says(!boss.refused, "boss is refused");
            says(case["shows"] != true || boss.shows, "boss sees it");
            says(case["does"].as_str().is_none_or(|does| does == boss.did), "boss does it");
            match case["staff"].as_str() {
                Some("refused") => says(staff == Got { refused: true, shows: false, did: String::new() }, "staff is refused"),
                Some("allowed") => says(staff == boss, "staff is allowed"),
                _ => says(keeps(&staff), "staff gets nothing"),
            }
            for consumed in [json!(""), json!("_empty"), json!("/addressed-elsewhere"), Value::Null] {
                let again = got(&mateu, case, "staff", Some(consumed.clone())).await;
                let same = case["staff"] == "allowed" && again == got(&mateu, case, "boss", Some(consumed.clone())).await;
                says(same || case["staff"] != "allowed" && keeps(&again), &format!("consumed {consumed}: {again:?}"));
            }
        }
    }
    assert!(wrong.is_empty(), "{} of {walked}\n{}", wrong.len(), wrong.join("\n"));
    assert_eq!(walked, 110);
}

/// The lists that only the menu of an app shows: here such a list has no address, and nobody opens it (`nowhere`, as
/// in .NET and Python). A menu item needs a route.
#[test]
fn what_is_left_out() {
    let table = table("who-sees-what/addresses");
    let known: Vec<&str> = ["closed", "one", "edit", "new", "menu", "presence", "final", "about"].into_iter().chain(ALONE.map(|(n, _)| n)).collect();
    assert!(table.as_object().unwrap().keys().all(|k| known.contains(&k.as_str())), "a table is not walked");
}

#[test]
fn an_address_is_read_in_one_way() {
    let table = table("who-sees-what/addresses");
    let cases = list(&table["final"]);
    assert_eq!(cases.len(), 13);
    for case in cases {
        assert_eq!(mateu::__private::final_address(case[0].as_str().unwrap()), case[1].as_str().unwrap());
    }
}
