//! Ports 6: a side panel and a planning board by hours written in a definition, and a `#[ui]` without its slash.

use mateu::prelude::*;
use mateu::{Mateu, RequestContext};
use serde_json::{Value, json};

#[ui("orders", title = "Orders")]
#[derive(Default)]
struct Orders {}
impl Page for Orders {
    fn component(&self) -> Option<Component> {
        Some(Text::new("The orders").into())
    }
}

async fn ask(mateu: &Mateu, body: Value) -> String {
    mateu.answer(&body, &RequestContext::default()).await.map(|a| a.to_string()).unwrap_or_else(|refused| refused.to_string())
}

#[tokio::test]
async fn a_ui_without_its_slash_answers_its_page_and_its_deep_links() {
    let mateu = Mateu::new().page::<Orders>().log(|_| {}).build().unwrap();
    for route in ["orders", "/orders", "/orders/"] {
        let answer = ask(&mateu, json!({"route": route})).await;
        assert!(answer.contains("The orders"), "{route}: {answer}");
    }
}

#[tokio::test]
async fn a_side_panel_a_box_and_a_board_by_hours_are_written_in_a_definition() {
    let root = std::env::temp_dir().join(format!("mateu-ports6-{}", std::process::id()));
    std::fs::create_dir_all(&root).unwrap();
    std::fs::write(
        root.join("plan.yaml"),
        "type: VerticalLayout\ncontent:\n  - {type: SplitLayout, masterWidth: 18rem, masterLabel: Conversations}\n  - {type: MessageInput, actionId: ask, text: Where is it?}\n  \
         - type: PlanningBoard\n    from: 2027-01-04\n    slotMinutes: 30\n    dayStart: 06:00\n    dayEnd: 22:00\n    blocks:\n      \
         - {id: t1, resourceId: v1, start: 2027-01-04, startTime: 08:10, endTime: '18:55:00'}\n      - {id: t2, resourceId: v1, start: 2027-01-05, end: 2027-01-06}\n",
    )
    .unwrap();
    let mateu = Mateu::new().definitions(&root).log(|_| {}).build().unwrap();
    let answer = ask(&mateu, json!({"route": "/plan"})).await;
    std::fs::remove_dir_all(&root).unwrap();
    for said in [
        r#""masterWidth":"18rem""#,
        r#""masterLabel":"Conversations""#,
        r#""text":"Where is it?""#,
        r#""slotMinutes":30"#,
        r#""dayStart":"06:00""#,
        r#""dayEnd":"22:00""#,
        r#""start":"2027-01-04T08:10""#,
        r#""end":"2027-01-04T18:55""#,
        r#""end":"2027-01-06""#,
    ] {
        assert!(answer.contains(said), "{said} in {answer}");
    }
    assert!(!answer.contains("startTime") && !answer.contains("endTime"), "{answer}");
}
