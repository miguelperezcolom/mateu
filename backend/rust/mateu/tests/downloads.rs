//! What leaves as a file: the lists, and the documents of the actions.

use base64::Engine;
use mateu::export::{ExportedFile, ListingExport, ListingExporter};
use mateu::http::{Http, HttpOptions, Request};
use mateu::prelude::*;
use mateu::{Forbidden, Pending};
use serde_json::{Value, json};
use std::cell::RefCell;

#[model]
#[derive(Default, Clone)]
struct Guest {
    id: String,
    name: String,
    #[field(label = "Nights booked")]
    nights: i64,
    #[field(hidden)]
    note: String,
    #[field(hidden_in_list)]
    phone: String,
    #[field(eyes_only(roles = ["boss"]))]
    rate: f64,
}

fn guests() -> Vec<Guest> {
    let guest = |id: &str, name: &str, nights| Guest { id: id.into(), name: name.into(), nights, note: "n".into(), phone: "p".into(), rate: 90.5 };
    vec![guest("1", "=cmd()", -2), guest("2", "Ann \"Bo\", Lee", 3), guest("3", "Zoe", 4)]
}

#[ui("/guests", title = "Guests")]
#[derive(Default)]
struct Guests;
impl Crud for Guests {
    type Row = Guest;
    async fn fetch(&self, _: &str) -> Result<Vec<Guest>, ActionError> {
        Ok(guests())
    }
    async fn get(&self, id: &str) -> Result<Option<Guest>, ActionError> {
        Ok(guests().into_iter().find(|g| g.id == id))
    }
    async fn save(&self, _: Guest) -> Result<(), ActionError> {
        Ok(())
    }
    async fn delete(&self, _: &str) -> Result<(), ActionError> {
        Ok(())
    }
    fn look(&self) -> ListLook {
        ListLook { exports: vec![ExportFormat::Excel, ExportFormat::Csv], ..ListLook::default() }
    }
}

thread_local!(static ASKED: RefCell<Vec<(String, String, usize, usize)>> = const { RefCell::new(vec![]) });

#[model]
#[derive(Default)]
struct ByName {
    name: String,
}

macro_rules! listing {
    ($route:literal $name:ident $exports:expr) => {
        #[ui($route)]
        #[derive(Default)]
        struct $name;
        impl List for $name {
            type Row = Guest;
            type Filters = ByName;
            async fn search(&self, query: Query<ByName>) -> Result<Found<Guest>, ActionError> {
                ASKED.with_borrow_mut(|a| a.push((query.text, query.filters.name, query.page, query.size)));
                Ok(Found::page(guests(), 3))
            }
            fn searchable(&self) -> bool {
                true
            }
            fn look(&self) -> ListLook {
                ListLook { exports: $exports, ..ListLook::default() }
            }
        }
    };
}
listing!("/arrivals" Arrivals vec![ExportFormat::Csv, ExportFormat::Pdf]);
listing!("/closed" Closed vec![]);

struct Sheets;
impl ListingExporter for Sheets {
    fn format(&self) -> ExportFormat {
        ExportFormat::Excel
    }
    fn export<'a>(&'a self, listing: &'a ListingExport) -> Pending<'a, ExportedFile> {
        Box::pin(async move {
            let ids: Vec<_> = listing.columns.iter().map(|c| c.id.as_str()).collect();
            Ok(ExportedFile::new(format!("{}|{}|{}", listing.title, ids.join(","), listing.rows.len())).filename("guests.xlsx"))
        })
    }
}

fn app() -> mateu::MateuBuilder {
    Mateu::new().page::<Guests>().page::<Arrivals>().page::<Closed>().log(|_| {})
}

async fn ask(app: mateu::MateuBuilder, who: &str, page: &str, action: &str, state: Value) -> Result<Value, Forbidden> {
    let identity = Some(Identity::named("ana").roles([who])).filter(|_| !who.is_empty());
    let body = json!({"route": format!("/{}", page.to_lowercase()), "serverSideType": page, "actionId": action, "componentState": state});
    app.build().unwrap().answer(&body, &RequestContext { identity, ..RequestContext::default() }).await
}

fn content(answer: &Value) -> String {
    let content = answer["commands"][0]["data"]["base64Content"].as_str().unwrap_or_else(|| panic!("no file: {answer}"));
    String::from_utf8(base64::engine::general_purpose::STANDARD.decode(content).unwrap()).unwrap()
}

#[tokio::test]
async fn a_crud_leaves_as_csv_with_what_its_caller_sees() {
    let answer = ask(app(), "", "Guests", "export-csv", json!({})).await.unwrap();
    assert_eq!((&answer["commands"][0]["type"], &answer["commands"][0]["data"]["filename"]), (&json!("DownloadFile"), &json!("export.csv")));
    assert_eq!(content(&answer), "Id,Name,Nights booked\n1,'=cmd(),-2\n2,\"Ann \"\"Bo\"\", Lee\",3\n3,Zoe,4\n");
    let of_the_boss = ask(app(), "boss", "Guests", "export-csv", json!({"nights": 4})).await.unwrap();
    assert_eq!(content(&of_the_boss), "Id,Name,Nights booked,Rate\n3,Zoe,4,90.5\n");
}

#[tokio::test]
async fn the_file_has_the_whole_search_and_not_a_page() {
    // Nobody is told by a filter what they may not read.
    let answer = ask(app(), "", "Guests", "export-csv", json!({"searchText": "zoe", "size": 1, "page": 4, "rate": 1})).await.unwrap();
    assert_eq!(content(&answer), "Id,Name,Nights booked\n3,Zoe,4\n");
    ask(app(), "", "Arrivals", "export-csv", json!({"searchText": "an", "name": "x", "size": 2, "page": 3})).await.unwrap();
    assert_eq!(ASKED.take(), [("an".to_string(), "x".to_string(), 0, 10_000)]);
}

#[tokio::test]
async fn excel_is_offered_when_somebody_writes_it() {
    let buttons = |answer: Value| {
        let text = answer.to_string();
        (text.contains("\"Export CSV\""), text.contains("\"Export Excel\""))
    };
    assert_eq!(buttons(ask(app(), "", "Guests", "", json!({})).await.unwrap()), (true, false));
    assert_eq!(buttons(ask(app().exporter(Sheets), "", "Guests", "", json!({})).await.unwrap()), (true, true));
    let answer = ask(app().exporter(Sheets), "", "Guests", "export-excel", json!({})).await.unwrap();
    assert_eq!((content(&answer).as_str(), &answer["commands"][0]["data"]["filename"]), ("Guests|id,name,nights|3", &json!("guests.xlsx")));
    let nobody = ask(app(), "", "Guests", "export-excel", json!({})).await.unwrap();
    assert_eq!(nobody["messages"][0]["title"], "Export not available");
}

#[tokio::test]
async fn a_list_that_offers_no_file_gives_none() {
    assert!(ask(app(), "", "Closed", "export-csv", json!({})).await.is_err());
    assert!(ask(app(), "", "Arrivals", "export-excel", json!({})).await.is_err());
    assert!(ASKED.take().is_empty());
    assert!(!ask(app(), "", "Closed", "", json!({})).await.unwrap().to_string().contains("export-csv"));
}

#[ui("/stay")]
#[derive(Default)]
struct Stay;
#[actions]
impl Stay {
    #[button]
    fn small(&self) -> Document {
        Document::pdf("a.pdf", *b"small").printed()
    }
    #[button]
    fn plain(&self) -> UiCommand {
        UiCommand::download_file("t.txt", "text/plain", "t")
    }
    #[button]
    fn later(&self) -> Vec<Effect> {
        vec![Document::lazy("big.csv", "text/csv", || async { Ok(b"a,b".to_vec()) }).into(), Message::success("Done").into()]
    }
    #[button]
    fn page(&self) -> Document {
        Document::inline("p.html", "text/html", "<b>x</b>")
    }
    #[button]
    fn broken(&self) -> Document {
        Document::lazy("b.csv", "text/csv", || async { Err(ActionError::new("the disk is full")) })
    }
    #[button]
    #[eyes_only(roles = ["boss"])]
    fn secret(&self) -> Document {
        Document::pdf("s.pdf", *b"s")
    }
}

fn site() -> Http {
    let options = HttpOptions { base_url: "/shop".into(), ..HttpOptions::default() };
    Http::new(Mateu::new().page::<Stay>().http(options).log(|_| {}).build().unwrap())
}
async fn pressed(site: &Http, action: &str) -> Value {
    let body = json!({"route": "/stay", "serverSideType": "Stay", "actionId": action}).to_string().into_bytes();
    let headers = vec![("content-type".into(), "application/json".into())];
    let request = Request { method: "POST".into(), path: "/shop/mateu/v3/sync/stay".into(), headers, body, ..Request::default() };
    serde_json::from_str(site.answer(request).await.text()).unwrap()
}
async fn fetched(site: &Http, method: &str, document: &Value) -> mateu::http::Response {
    let path = document["url"].as_str().unwrap_or_else(|| panic!("no address: {document}")).into();
    site.answer(Request { method: method.into(), path, ..Request::default() }).await
}
fn header<'r>(response: &'r mateu::http::Response, name: &str) -> &'r str {
    response.headers.iter().find(|(n, _)| n == name).map_or("", |(_, v)| v)
}

#[tokio::test]
async fn a_small_document_goes_in_the_answer() {
    let site = site();
    let small = &pressed(&site, "small").await["commands"][0];
    let data = json!({"filename": "a.pdf", "mimeType": "application/pdf", "base64Content": "c21hbGw=", "disposition": "inline", "print": true});
    assert_eq!((&small["type"], &small["data"]), (&json!("DownloadFile"), &data));
    let plain = &pressed(&site, "plain").await["commands"][0];
    assert_eq!(plain["data"], json!({"filename": "t.txt", "mimeType": "text/plain", "base64Content": "dA=="}));
}

#[tokio::test]
async fn the_others_are_fetched_once() {
    let site = site();
    let answer = pressed(&site, "later").await;
    assert_eq!(answer["messages"][0]["text"], "Done");
    let document = &answer["commands"][0]["data"];
    assert!(document["url"].as_str().unwrap().starts_with("/shop/mateu/v3/documents/") && document.get("base64Content").is_none());
    // Asking what is there does not spend it.
    assert_eq!(fetched(&site, "HEAD", document).await.status, 404);
    let first = fetched(&site, "GET", document).await;
    assert_eq!((first.status, first.text(), header(&first, "Content-Type")), (200, "a,b", "text/csv"));
    assert_eq!((header(&first, "Cache-Control"), header(&first, "X-Content-Type-Options")), ("no-store", "nosniff"));
    assert_eq!(header(&first, "Content-Disposition"), "attachment; filename=\"big.csv\"; filename*=UTF-8''big.csv");
    let again = fetched(&site, "GET", document).await;
    assert_eq!((again.status, header(&again, "Cache-Control")), (404, "no-store"));
    let broken = pressed(&site, "broken").await;
    let failed = fetched(&site, "GET", &broken["commands"][0]["data"]).await;
    assert_eq!((failed.status, failed.text()), (500, ""));
}

#[tokio::test]
async fn what_a_browser_runs_is_not_run_as_the_application() {
    let site = site();
    let answer = pressed(&site, "page").await;
    let page = fetched(&site, "GET", &answer["commands"][0]["data"]).await;
    let policies: Vec<_> = page.headers.iter().filter(|(n, _)| n.eq_ignore_ascii_case("Content-Security-Policy")).map(|(_, v)| v.as_str()).collect();
    assert_eq!((page.text(), policies), ("<b>x</b>", vec!["sandbox"]));
    assert!(!pressed(&site, "secret").await.to_string().contains("DownloadFile"));
}
