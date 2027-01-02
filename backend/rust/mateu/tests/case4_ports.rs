//! What the cases added in Java (ports 3): focus from the server, free values in a combobox, fixed rows of a list,
//! bulk buttons that bring their row boxes, and a record page's banners and buttons.

use mateu::listing::{Editable, Found, List, Navigable, NoFilters, Query};
use mateu::prelude::*;
use mateu::{Mateu, RequestContext};
use serde_json::{Value, json};

#[ui("/mail", title = "Mail")]
#[derive(Default)]
struct Mail {
    #[field(stereotype = "combobox", allow_custom_value)]
    subject: String,
    #[field(stereotype = "combobox")]
    folder: String,
}

#[actions]
impl Mail {
    #[action]
    fn next(&self) -> UiCommand {
        UiCommand::focus("folder")
    }
}

#[model]
#[derive(Default, Clone)]
struct Guest {
    name: String,
}

#[ui("/stay", title = "Stay")]
#[derive(Default)]
struct Stay {
    #[field(not_creatable, not_deletable)]
    guests: Vec<Guest>,
    visitors: Vec<Guest>,
}

#[model]
#[derive(Default, Clone)]
struct Record {
    id: String,
    guest: String,
}
impl Page for Record {
    fn banners(&self) -> Option<Vec<PageBanner>> {
        Some(vec![PageBanner::new("WARNING", "Overdue").description("Since May")])
    }
}

#[actions]
impl Record {
    #[button]
    fn pay(&self) -> Message {
        Message::new(format!("paid {}", self.guest))
    }
    #[toolbar]
    fn send(&self) -> Message {
        Message::new(format!("sent {}", self.guest))
    }
}

fn record() -> Record {
    Record { id: "1".into(), guest: "Ann".into() }
}

#[ui("/stays", title = "Stays")]
#[derive(Default)]
struct Stays;
impl List for Stays {
    type Row = Record;
    type Filters = NoFilters;
    async fn search(&self, _: Query<NoFilters>) -> Result<Found<Record>, ActionError> {
        Ok(vec![record()].into())
    }
}
impl Navigable for Stays {
    type Detail = Record;
    async fn view(&self, _: &str) -> Result<Option<Record>, ActionError> {
        Ok(Some(record()))
    }
}

#[ui("/edited", title = "Edited")]
#[derive(Default)]
struct Edited;
impl List for Edited {
    type Row = Record;
    type Filters = NoFilters;
    async fn search(&self, _: Query<NoFilters>) -> Result<Found<Record>, ActionError> {
        Ok(vec![record()].into())
    }
}
impl Navigable for Edited {
    type Detail = Record;
    async fn view(&self, _: &str) -> Result<Option<Record>, ActionError> {
        Ok(Some(record()))
    }
}
impl Editable for Edited {
    type Editor = Record;
    async fn edit(&self, _: &str) -> Result<Option<Record>, ActionError> {
        Ok(Some(record()))
    }
    async fn save(&self, _: Record) -> Result<Option<String>, ActionError> {
        Ok(None)
    }
}

#[ui("/plain", title = "Plain")]
#[derive(Default)]
struct Plain;
impl List for Plain {
    type Row = Record;
    type Filters = NoFilters;
    async fn search(&self, _: Query<NoFilters>) -> Result<Found<Record>, ActionError> {
        Ok(vec![record()].into())
    }
}
#[actions]
impl Plain {
    #[list_toolbar_button]
    fn archive_all(&self) -> Message {
        Message::new("archived")
    }
}

/// A refused call answers what was refused, as text.
async fn ask(route: &str, action: &str, server_side_type: &str, state: Value) -> String {
    let app = Mateu::new().page::<Mail>().page::<Stay>().page::<Stays>().page::<Edited>().page::<Plain>().build().unwrap();
    let consumed = format!("/{}", route.split('/').nth(1).unwrap_or_default());
    let rq = json!({"route": route, "consumedRoute": consumed, "actionId": action, "serverSideType": server_side_type, "componentState": state});
    app.answer(&rq, &RequestContext::default()).await.unwrap_or_else(|refused| json!(refused.to_string())).to_string()
}

#[tokio::test]
async fn a_combobox_takes_what_is_typed_and_the_server_moves_the_focus() {
    assert_eq!(ask("/mail", "", "Mail", json!({})).await.matches("\"allowCustomValue\":true").count(), 1);
    let answer = ask("/mail", "next", "Mail", json!({})).await;
    assert!(answer.contains("\"type\":\"Focus\"") && answer.contains("\"data\":\"folder\""), "{answer}");
}

#[tokio::test]
async fn fixed_rows_are_neither_advertised_nor_served() {
    let loaded = ask("/stay", "", "Stay", json!({})).await;
    assert!(loaded.contains("\"rowsNotCreatable\":true") && loaded.contains("\"rowsNotDeletable\":true"), "{loaded}");
    assert!(loaded.contains("visitors_add"));
    for gone in ["guests_add", "guests_create", "guests_remove"] {
        assert!(!loaded.contains(gone), "{gone}");
    }
    for action in ["guests_add", "guests_remove"] {
        let answer = ask("/stay", action, "Stay", json!({"guests": [{"name": "Ann", "_rowNumber": 0}], "visitors": []})).await;
        assert!(answer.contains("The rows of this list are fixed.") && !answer.contains("_rowNumber"), "{answer}");
    }
}

#[tokio::test]
async fn a_record_only_opened_shows_and_runs_its_banners_and_buttons() {
    let page = ask("/stays/1", "", "Stays", json!({})).await;
    assert!(page.contains("Overdue"), "{page}");
    assert!(page.contains("\"actionId\":\"action-on-view-pay\"") && page.contains("\"actionId\":\"action-on-view-send\""), "{page}");
    let paid = ask("/stays/1", "action-on-view-pay", "Stays", json!({})).await;
    assert!(paid.contains("paid Ann"), "{paid}");
}

#[tokio::test]
async fn the_edit_form_shows_the_banners() {
    assert!(ask("/edited/1/edit", "", "Edited", json!({})).await.contains("Overdue"));
    assert!(!ask("/edited/1", "", "Edited", json!({})).await.contains("action-on-view-pay"));
}

#[tokio::test]
async fn a_bulk_button_brings_the_boxes_and_reads_as_words() {
    let page = ask("/plain", "", "Plain", json!({})).await;
    assert!(page.contains("\"rowsSelectionEnabled\":true") && page.contains("\"label\":\"Archive all\""), "{page}");
    assert!(page.contains("\"rowsSelectedRequired\":true"), "{page}");
}
