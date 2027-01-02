//! What case 9 (a financial dashboard) found in Rust.

use mateu::listing::{Found, List, NoFilters, Query};
use mateu::prelude::*;
use mateu::{Mateu, RequestContext, Route};
use serde_json::{Value, json};

#[derive(Choices, Clone, Copy, Default, Debug, PartialEq)]
enum Month {
    #[default]
    June,
    August,
}

#[model]
#[derive(Default, Clone)]
struct Line {
    id: String,
}

#[ui("/lines", title = "Lines")]
#[derive(Default)]
struct Lines {
    month: Option<Month>,
    company: Option<Month>,
    count: Option<i64>,
    flag: Option<bool>,
    months: Vec<Month>,
    maybe: Option<Vec<Month>>,
}

impl List for Lines {
    type Row = Line;
    type Filters = NoFilters;
    async fn search(&self, _: Query<NoFilters>) -> Result<Found<Line>, ActionError> {
        let id = format!("{:?} {:?} {:?} {:?} {:?} {:?}", self.month, self.company, self.count, self.flag, self.months, self.maybe);
        Ok(vec![Line { id }].into())
    }
}

#[ui("/figure", title = "Figure")]
#[derive(Default)]
struct Figure {
    #[field(subresource)]
    list: Lines,
}

impl Page for Figure {
    fn opened(&mut self, _: &RequestContext) {
        self.list = Lines {
            month: Some(Month::August),
            company: Some(Month::June),
            count: Some(0),
            flag: Some(false),
            months: vec![Month::August],
            maybe: Some(vec![Month::August]),
        };
    }
}

#[ui("/x", title = "X")]
#[derive(Default)]
struct Routed {
    month: Option<Month>,
    count: Option<i64>,
    flag: Option<bool>,
    months: Vec<Month>,
    maybe: Option<Vec<Month>>,
    name: Option<String>,
    said: String,
}

#[actions]
impl Routed {
    #[button]
    fn show(&mut self) -> Effect {
        self.said = format!("{:?} {:?} {:?} {:?} {:?} {:?}", self.month, self.count, self.flag, self.months, self.maybe, self.name);
        Effect::Refresh
    }
}

fn app() -> Mateu {
    Mateu::new()
        .page::<Figure>()
        .page::<Lines>()
        .route(Route::to::<Routed>("routed/:month/:count/:flag/:months/:maybe/:name"))
        .log(|_| {})
        .build()
        .expect("sound screens")
}

async fn say(mateu: &Mateu, body: Value) -> Value {
    mateu.answer(&body, &RequestContext::default()).await.expect("not refused")
}

fn find<'v>(value: &'v Value, yes: &dyn Fn(&Value) -> bool) -> Option<&'v Value> {
    if yes(value) {
        return Some(value);
    }
    match value {
        Value::Array(all) => all.iter().find_map(|v| find(v, yes)),
        Value::Object(all) => all.values().find_map(|v| find(v, yes)),
        _ => None,
    }
}

#[tokio::test]
async fn what_the_page_puts_in_a_list_reaches_search() {
    let mateu = app();
    let page = say(&mateu, json!({"route": "figure", "consumedRoute": "_empty"})).await;
    let island = find(&page, &|n| n["type"] == "ServerSide" && n["serverSideType"] == "Lines").expect("the list is in the page");
    let route = island["route"].as_str().unwrap().to_string();
    let state = island["initialData"].clone();
    let found = say(&mateu, json!({"route": route, "serverSideType": "Lines", "actionId": "search", "componentState": state})).await;
    let row = find(&found, &|n| n["id"].is_string() && n["id"].as_str().unwrap().contains("Some")).map(|r| r["id"].clone());
    assert_eq!(row, Some(json!("Some(August) Some(June) Some(0) Some(false) [August] Some([August])")), "{island:#}");
}

#[tokio::test]
async fn the_route_fills_every_optional_field() {
    let mateu = app();
    let route = "routed/AUGUST/3/true/AUGUST/AUGUST/Ann";
    let answer = say(&mateu, json!({"route": route, "consumedRoute": "_empty", "serverSideType": "Routed", "actionId": "show"})).await;
    let said = find(&answer, &|n| n["said"].as_str().is_some_and(|s| !s.is_empty())).map(|r| r["said"].clone());
    assert_eq!(said, Some(json!("Some(August) Some(3) Some(true) [August] Some([August]) Some(\"Ann\")")), "{answer:#}");
}

#[ui("/pl", title = "Profit and loss")]
#[derive(Default)]
struct Pl {
    company: Option<String>,
    period: Option<Month>,
    said: String,
}

#[actions]
impl Pl {
    #[button]
    fn show(&mut self) -> Effect {
        self.said = format!("{:?} {:?}", self.company, self.period);
        Effect::Refresh
    }
}

#[tokio::test]
async fn a_route_written_in_code_fills_the_parameters_of_a_screen_that_has_an_address() {
    let mateu = Mateu::new().page::<Pl>().route(Route::to::<Pl>("pl/:company/:period")).log(|_| {}).build().unwrap();
    for body in [
        json!({"route": "pl/Coast/Aug", "consumedRoute": "_empty", "actionId": ""}),
        json!({"route": "pl/Coast/Aug", "consumedRoute": "_empty", "serverSideType": "Pl", "actionId": ""}),
        json!({"route": "/pl/Coast/Aug", "consumedRoute": "pl/Coast/Aug", "serverSideType": "Pl", "actionId": "show", "componentState": {}}),
    ] {
        let answer = say(&mateu, body.clone()).await;
        let company = find(&answer, &|n| n["company"] == "Coast");
        assert!(company.is_some(), "{body}: {answer:#}");
    }
}

#[model]
#[derive(Default, Clone)]
struct Period {
    from: i64,
    name: String,
}

#[ui("/nested", title = "Nested")]
#[derive(Default)]
struct NestedList {
    period: Option<Period>,
    periods: Vec<Period>,
}

impl List for NestedList {
    type Row = Line;
    type Filters = NoFilters;
    async fn search(&self, _: Query<NoFilters>) -> Result<Found<Line>, ActionError> {
        let one = self.period.as_ref().map(|p| format!("{} {}", p.from, p.name));
        let many: Vec<_> = self.periods.iter().map(|p| p.name.clone()).collect();
        Ok(vec![Line { id: format!("{one:?} {many:?}") }].into())
    }
}

#[ui("/holder", title = "Holder")]
#[derive(Default)]
struct Holder {
    #[field(subresource)]
    list: NestedList,
}

impl Page for Holder {
    fn opened(&mut self, _: &RequestContext) {
        let p = Period { from: 2, name: "b".into() };
        self.list = NestedList { period: Some(p.clone()), periods: vec![p] };
    }
}

#[tokio::test]
async fn structs_the_page_puts_in_a_list_reach_search() {
    let mateu = Mateu::new().page::<Holder>().page::<NestedList>().log(|_| {}).build().unwrap();
    let page = say(&mateu, json!({"route": "holder", "consumedRoute": "_empty"})).await;
    let island = find(&page, &|n| n["type"] == "ServerSide" && n["serverSideType"] == "NestedList").unwrap();
    let body = json!({"route": island["route"], "serverSideType": "NestedList", "actionId": "search", "componentState": island["initialData"]});
    let found = say(&mateu, body).await;
    assert!(find(&found, &|n| n["id"] == "Some(\"2 b\") [\"b\"]").is_some(), "{found:#}");
}

#[ui("/query", title = "Query")]
#[derive(Default)]
struct Queried {
    company: Option<String>,
    month: Option<Month>,
    year: i64,
    said: String,
    #[field(read_only)]
    locked: String,
}

impl Page for Queried {
    fn opened(&mut self, r: &RequestContext) {
        self.said = format!(
            "{} {} {:?} {:?} {} {}",
            r.route,
            r.action_id,
            r.query.get("company"),
            r.app_state.get("city").and_then(Value::as_str),
            r.is_load(),
            self.year
        );
    }
}

#[tokio::test]
async fn the_query_fills_the_fields_and_the_request_says_what_it_is_about() {
    let mateu = Mateu::new().page::<Queried>().log(|_| {}).build().unwrap();
    let body = json!({"route": "/query?company=Costa%20Sur&month=August&year=2026&locked=x", "consumedRoute": "_empty", "actionId": "",
        "serverSideType": "Queried", "appState": {"city": "palma"}, "componentState": {}});
    let answer = say(&mateu, body).await;
    let state = find(&answer, &|n| n["said"].is_string()).unwrap();
    assert_eq!((&state["company"], &state["month"], &state["year"]), (&json!("Costa Sur"), &json!("AUGUST"), &json!(2026)), "{answer:#}");
    assert_eq!(state["locked"], "");
    assert_eq!(state["said"], "query  Some(\"Costa Sur\") Some(\"palma\") true 2026");
}

#[tokio::test]
async fn what_the_browser_holds_comes_before_the_query() {
    let mateu = Mateu::new().page::<Queried>().log(|_| {}).build().unwrap();
    let body = json!({"route": "/query?year=2026", "consumedRoute": "query", "actionId": "", "serverSideType": "Queried",
        "componentState": {"year": 2030}});
    let answer = say(&mateu, body).await;
    assert_eq!(find(&answer, &|n| n["said"].is_string()).unwrap()["year"], 2030, "{answer:#}");
}

#[ui("/figures", title = "Figures")]
#[derive(Default)]
struct Figures {
    #[field(div_style = "height: 320px")]
    chart: Component,
    cards: Component,
    grid: Component,
}

#[actions]
impl Figures {
    #[action]
    fn open_figure(&self) {}
}

impl Page for Figures {
    fn opened(&mut self, _: &RequestContext) {
        self.chart = Component::from(mateu::wire::ChartDto::new()).style("width: 50%");
        self.cards = MetricCard::new("Revenue", "1").action_id("open_figure").into();
        self.grid = mateu::matrix::MatrixGrid::new("m").cell_action_id("open_figure").edit_action_id("not_there").into();
    }
}

#[tokio::test]
async fn an_action_is_named_as_the_method_is_written_and_one_there_is_not_is_warned() {
    let said = std::sync::Arc::new(std::sync::Mutex::new(Vec::<String>::new()));
    let heard = said.clone();
    let mateu = Mateu::new().page::<Figures>().log(move |line| heard.lock().unwrap().push(line.into())).build().unwrap();
    let answer = say(&mateu, json!({"route": "figures", "consumedRoute": "_empty"})).await;
    assert!(find(&answer, &|n| n["actionId"] == "openFigure" && n["type"] == "MetricCard").is_some(), "{answer:#}");
    assert!(find(&answer, &|n| n["cellActionId"] == "openFigure").is_some(), "{answer:#}");
    assert!(find(&answer, &|n| n["id"] == "openFigure").is_some(), "{answer:#}");
    let warned = said.lock().unwrap().join("\n");
    assert!(warned.contains("not_there") && !warned.contains("open_figure"), "{warned}");
}

#[ui("/one-chart", title = "One chart")]
#[derive(Default)]
struct OneChart {
    name: String,
    #[field(div_style = "height: 320px")]
    chart: Component,
}

impl Page for OneChart {
    fn opened(&mut self, _: &RequestContext) {
        self.chart = Component::from(mateu::wire::ChartDto::new()).style("width: 50%");
    }
}

#[tokio::test]
async fn the_style_of_a_component_field_travels() {
    let mateu = Mateu::new().page::<Figures>().page::<OneChart>().log(|_| {}).build().unwrap();
    let both = "width: 50%;height: 320px";
    let form = say(&mateu, json!({"route": "one-chart", "consumedRoute": "_empty"})).await;
    assert!(find(&form, &|n| n["metadata"]["type"] == "CustomField" && n["style"] == both).is_some(), "{form:#}");
    let dashboard = say(&mateu, json!({"route": "figures", "consumedRoute": "_empty"})).await;
    assert!(find(&dashboard, &|n| n["metadata"]["type"] == "Chart" && n["style"] == both).is_some(), "{dashboard:#}");
}

#[derive(Default)]
#[model]
struct Probe {
    id: String,
}

#[derive(Default)]
#[model]
struct WithActions {
    id: String,
}

#[ui("/probes", title = "Probes")]
#[derive(Default)]
struct NoHooks {
    probe: Probe,
    other: WithActions,
}

#[test]
fn a_struct_can_be_called_as_a_hidden_type_of_the_macros() {
    assert!(Mateu::new().page::<NoHooks>().build().is_ok());
}

#[ui("/changes", title = "Changes", trigger(on = "OnValueChange", action = "load_month", property_name = "month"))]
#[derive(Default)]
struct Changes {
    month: Option<Month>,
    said: String,
}

#[actions]
impl Changes {
    #[action]
    fn load_month(&mut self) -> Effect {
        self.said = format!("{:?}", self.month);
        Effect::Refresh
    }
}

#[tokio::test]
async fn a_change_of_a_value_runs_its_action() {
    let mateu = Mateu::new().page::<Changes>().log(|_| {}).build().unwrap();
    let page = say(&mateu, json!({"route": "changes", "consumedRoute": "_empty"})).await;
    assert!(find(&page, &|n| n["type"] == "OnValueChange" && n["actionId"] == "loadMonth" && n["propertyName"] == "month").is_some(), "{page:#}");
    let body =
        json!({"route": "changes", "consumedRoute": "changes", "serverSideType": "Changes", "actionId": "loadMonth", "componentState": {"month": "AUGUST"}});
    let answer = say(&mateu, body).await;
    assert!(find(&answer, &|n| n["said"] == "Some(August)").is_some(), "{answer:#}");
}
