//! What the cases added in Java (ports 4): a list that scrolls without end or waits for the query, a component that a
//! rule hides, the option a context selector starts with, a Kanban column's limit and the code viewer.

use mateu::listing::{Found, List, ListLook, Navigable, NoFilters, Query};
use mateu::prelude::*;
use mateu::{Effect, Mateu, RequestContext, wire};
use serde_json::{Value, json};

#[model]
#[derive(Default, Clone)]
struct Row {
    id: String,
}

macro_rules! list {
    ($name:ident, $route:literal, $look:expr) => {
        #[ui($route, title = "Rows")]
        #[derive(Default)]
        struct $name;
        impl List for $name {
            type Row = Row;
            type Filters = NoFilters;
            async fn search(&self, _: Query<NoFilters>) -> Result<Found<Row>, ActionError> {
                Ok(vec![Row { id: "1".into() }].into())
            }
            fn look(&self) -> ListLook {
                $look
            }
        }
    };
}

list!(Plain, "/plain", ListLook::default());
list!(Feed, "/feed", ListLook { infinite_scrolling: true, ..Default::default() });
list!(Asks, "/asks", ListLook { waits_for_search: true, ..Default::default() });
list!(Opens, "/opens", ListLook { infinite_scrolling: true, bulk_bar: true, waits_for_search: true, ..Default::default() });
impl Navigable for Opens {
    type Detail = Row;
    async fn view(&self, _: &str) -> Result<Option<Row>, ActionError> {
        Ok(None)
    }
}

const SOURCE: &str = "if (a) {\n\tb = \"${state.x} <b>\";\n}\n";

#[ui("/code", title = "Code")]
struct CodePage {
    #[field(hidden = "!state.show")]
    ruled: Component,
    plain: Component,
    file: Component,
    bare: Component,
    board: Component,
    show: bool,
}

impl Default for CodePage {
    fn default() -> Self {
        let column = |id: &str| wire::KanbanColumnDto::new().id(id);
        Self {
            ruled: Text::new("ruled content").into(),
            plain: Text::new("plain content").into(),
            file: Code::new(SOURCE).id("file").before("").file_name("A.java").line_numbers(false).line_action_id("comment").into(),
            bare: Code::new("").first_line(1).into(),
            board: wire::KanbanDto::new().columns(vec![column("a").limit(5), column("b")]).into(),
            show: false,
        }
    }
}

#[actions]
impl CodePage {
    #[action]
    fn comment(&self) {}
}

#[derive(Choices, Clone, Debug)]
enum City {
    #[choice("palma")]
    Palma,
    #[allow(dead_code)]
    #[choice("madrid")]
    Madrid,
}

#[ui("/selectors", app = "Selectors")]
#[derive(Default)]
struct Selectors {}

#[actions]
impl Selectors {
    #[app_context(label = "City", default_value = "madrid")]
    fn city(&self) -> City {
        City::Palma
    }
    #[app_context("Other")]
    fn other(&self) -> City {
        City::Palma
    }
}

async fn ask(route: &str, server_side_type: &str) -> Value {
    let app = Mateu::new().page::<Plain>().page::<Feed>().page::<Asks>().page::<Opens>().page::<CodePage>().page::<Selectors>().build().unwrap();
    let rq = json!({"route": route, "consumedRoute": route, "actionId": "", "serverSideType": server_side_type, "componentState": {}});
    app.answer(&rq, &RequestContext::default()).await.unwrap_or_else(|refused| json!(refused.to_string()))
}

fn walk<'a>(node: &'a Value, out: &mut Vec<&'a Value>) {
    match node {
        Value::Array(items) => items.iter().for_each(|i| walk(i, out)),
        Value::Object(members) => {
            out.push(node);
            members.values().for_each(|v| walk(v, out));
        }
        _ => {}
    }
}

fn all(answer: &Value) -> Vec<&Value> {
    let mut out = vec![];
    walk(answer, &mut out);
    out
}

fn of_type<'a>(answer: &'a Value, wire_type: &str) -> Vec<&'a Value> {
    all(answer).into_iter().filter(|n| n["type"] == wire_type).collect()
}

fn searches(answer: &Value) -> usize {
    of_type(answer, "OnLoad").iter().filter(|t| t["actionId"] == "search").count()
}

#[tokio::test]
async fn a_list_scrolls_without_end_and_waits_for_the_query_when_it_says_so() {
    let plain = ask("/plain", "Plain").await;
    assert_ne!(of_type(&plain, "Crud")[0]["infiniteScrolling"], true);
    assert_eq!(searches(&plain), 1);
    assert_eq!(of_type(&ask("/feed", "Feed").await, "Crud")[0]["infiniteScrolling"], true);
    assert_eq!(searches(&ask("/asks", "Asks").await), 0);
    let opens = ask("/opens", "Opens").await;
    let crud = of_type(&opens, "Crud")[0];
    assert_eq!((crud["infiniteScrolling"].as_bool(), crud["bulkBar"].as_bool(), searches(&opens)), (Some(true), Some(true), 0));
}

#[tokio::test]
async fn a_component_with_a_rule_carries_the_name_the_rule_says() {
    let answer = ask("/code", "CodePage").await;
    let ids: Vec<_> = all(&answer).into_iter().filter(|n| n["metadata"]["type"] == "CustomField").map(|n| n["id"].as_str().unwrap()).collect();
    assert_eq!(ids[..2], ["ruled", "fieldId"]);
}

#[tokio::test]
async fn a_context_selector_says_its_default_only_when_it_has_one() {
    let answer = ask("/selectors", "Selectors").await;
    let selectors = all(&answer).into_iter().find_map(|n| n["contextSelectors"].as_array()).unwrap();
    assert_eq!(selectors[0]["defaultValue"], "madrid");
    assert!(selectors[1].get("defaultValue").is_none());
}

#[tokio::test]
async fn the_code_travels_untouched_says_only_what_it_has_to_and_its_line_action_is_advertised() {
    let answer = ask("/code", "CodePage").await;
    let codes = of_type(&answer, "Code");
    assert_eq!(
        codes,
        [&json!({"type": "Code", "code": SOURCE, "before": "", "fileName": "A.java", "lineActionId": "comment"}), &json!({"type": "Code", "code": ""}),]
    );
    let actions = answer["fragments"][0]["component"]["actions"].as_array().unwrap();
    assert!(actions.iter().any(|a| a["id"] == "comment"));
    let columns = &of_type(&answer, "Kanban")[0]["columns"];
    assert_eq!(columns[0]["limit"], 5);
    assert!(columns[1].get("limit").is_none());
}

/// A form under a line of the code: its field is the page's and its button runs an action of the page.
#[ui("/review", title = "Review")]
#[derive(Default)]
struct ReviewPage {
    comment: String,
    said: String,
}

impl Page for ReviewPage {
    fn component(&self) -> Option<Component> {
        let form = VerticalLayout::new(parts![FormField::new("comment"), Button::new("Say", "say"), Text::new(self.said.clone())]);
        Some(Code::new("a").before("b").side_by_side(true).notes(vec![CodeNote::new(1).end_line(1).content(form)]).into())
    }
}

#[actions]
impl ReviewPage {
    #[action]
    fn say(&mut self) -> Effect {
        self.said = format!("Said: {}", self.comment);
        Effect::Refresh
    }
}

#[tokio::test]
async fn a_note_holds_a_form_whose_field_and_action_are_the_pages() {
    let app = Mateu::new().page::<ReviewPage>().build().unwrap();
    let run = async |action: &str, state: Value| {
        let rq = json!({"route": "/review", "consumedRoute": "/review", "actionId": action, "serverSideType": "ReviewPage", "componentState": state});
        app.answer(&rq, &RequestContext::default()).await.unwrap_or_else(|refused| json!(refused.to_string()))
    };
    let first = run("", json!({})).await;
    let code = of_type(&first, "Code")[0].clone();
    assert_eq!(code["sideBySide"], true);
    assert_eq!(code["notes"][0]["line"], 1);
    assert!(code["notes"][0].get("endLine").is_none());
    let fields: Vec<_> = of_type(&code["notes"], "FormField").iter().map(|f| f["fieldId"].clone()).collect();
    assert_eq!(fields, [json!("comment")]);
    assert!(first["fragments"][0]["component"]["actions"].as_array().unwrap().iter().any(|a| a["id"] == "say"), "{first}");
    let answer = run("say", json!({"comment": "Why?"})).await;
    assert!(all(&answer).iter().any(|n| n["text"] == "Said: Why?"), "{answer}");
}
