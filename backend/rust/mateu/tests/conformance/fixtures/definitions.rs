//! Wizards, archetypes, templates and the pages written in YAML.

use mateu::prelude::*;
use std::path::Path;

/// The server of the cases that have one of their own: no pages in code, and the definitions of `specs/ui`.
pub fn server_of(case: &str) -> Option<Mateu> {
    let case = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../conformance/cases").join(case);
    let specs = case.join("specs/ui");
    if !specs.is_dir() {
        return None;
    }
    let server = Mateu::new().definitions(specs).log(|_| {});
    let request = std::fs::read_to_string(case.join("request.json")).unwrap_or_default();
    let environment = serde_json::from_str::<serde_json::Value>(&request).ok().and_then(|r| r["environment"].as_str().map(String::from));
    let server = environment.into_iter().fold(server, |server, name| server.environment(name));
    Some(server.build().unwrap_or_else(|e| panic!("{}: {e}", case.display())))
}

cases! {
    "wizard" => SignUpWizard,
    "wizard-step-2" => SignUpWizard,
    "wizard-accordion" => AccordionSignUpWizard,
    "wizard-accumulative" => AccumulativeSignUpWizard,
    "wizard-completion-error" => RefusedSignUpWizard,
    "wizard-completed" => CompletedSignUpWizard,
    "wizard-rules" => RulesWizard,
    "wizard-rules-next" => RulesWizard,
    "wizard-rules-veto" => RulesWizard,
    "wizard-step-button" => RulesWizard,
    "wizard-toolbar-run" => RulesWizard,
    "wizard-labels" => LabelledWizard,
    "dashboard" => DashboardPage,
    "editable-view" => ProfileView,
    "editable-view-edit" => ProfileView,
    "foldout-detail" => FoldoutDetailView,
    "collection-detail" => HotelCollection,
    "collection-detail-tree" => CatalogueTree,
    "collection-detail-tree-view" => CatalogueTree,
}

/// The same wizard with each look and each ending.
macro_rules! sign_up {
    ($name:ident, $route:literal, $($option:tt)*) => {
        #[ui($route, title = "Sign up", $($option)*)]
        struct $name {
            #[field(required, step = 1)]
            email: String,
            #[field(step = 2)]
            seats: i64,
            #[field(step = 3)]
            reference: String,
        }
        fresh!($name { email = "", seats = 1, reference = "" });

        impl Wizard for $name {
            fn step_title(&self, step: i64) -> Option<String> {
                ["Account", "Plan", "Done"].get(step as usize - 1).map(|t| t.to_string())
            }
        }
    };
}

sign_up!(SignUpWizard, "/conformance/wizard",);
sign_up!(AccordionSignUpWizard, "/conformance/wizard-accordion", wizard(layout = "accordion"));
sign_up!(AccumulativeSignUpWizard, "/conformance/wizard-accumulative", wizard(layout = "accumulative"));
sign_up!(RefusedSignUpWizard, "/conformance/wizard-completion-error",);
sign_up!(CompletedSignUpWizard, "/conformance/wizard-completed",);
#[actions]
impl CompletedSignUpWizard {
    #[wizard_completion("Sign up")]
    fn sign_up(&self) -> Vec<Message> {
        vec![Message::success("Welcome"), Message::warning("Confirm your email")]
    }
}

#[actions]
impl SignUpWizard {
    #[wizard_completion("Sign up")]
    fn sign_up(&self) {}
}
#[actions]
impl AccordionSignUpWizard {
    #[wizard_completion("Sign up")]
    fn sign_up(&self) {}
}
#[actions]
impl AccumulativeSignUpWizard {
    #[wizard_completion("Sign up")]
    fn sign_up(&self) {}
}
#[actions]
impl RefusedSignUpWizard {
    #[wizard_completion("Sign up")]
    fn sign_up(&self) -> Message {
        Message::error("No seats left on that plan.")
    }
}

#[ui("/conformance/wizard-labels", title = "Join", wizard(back = "Previous", next = "Continue"))]
struct LabelledWizard {
    #[field(step = 1)]
    name: String,
    #[field(step = 2)]
    city: String,
    #[field(step = 3)]
    agree: bool,
    #[field(step = 4)]
    reference: String,
}
fresh!(LabelledWizard { name = "Ada", city = "London", agree = false, reference = "" });

impl Wizard for LabelledWizard {
    fn step_title(&self, step: i64) -> Option<String> {
        ["Who", "Where", "Confirm", "Thanks"].get(step as usize - 1).map(|t| t.to_string())
    }
}

#[actions]
impl LabelledWizard {
    #[wizard_completion("Join")]
    fn join(&self) {}
}

#[ui("/conformance/dashboard", title = "Ops dashboard")]
struct DashboardPage {
    revenue: Component,
    occupancy: Component,
    overdue: Component,
    #[field(panel("Notes", subtitle = "Today"))]
    notes: Component,
}
fresh!(DashboardPage {
    revenue = MetricCard::new("Revenue", "1.2").unit("M€").trend("up").trend_label("+8%"),
    occupancy = MetricCard::new("Occupancy", "87%"),
    overdue = MetricCard::new("Overdue", "12").trend("down").lower_is_better(true),
    notes = Text::new("All systems nominal"),
});

#[model]
struct Profile {
    #[field(required)]
    name: String,
    city: String,
}
fresh!(Profile { name = "Ada", city = "London" });

#[ui("/conformance/editable-view", title = "Profile")]
#[derive(Default)]
struct ProfileView;

impl EditableView for ProfileView {
    type Record = Profile;
    async fn load(&self, _: &RequestContext) -> Result<Profile, ActionError> {
        Ok(Profile::default())
    }
    async fn save(&self, _: Profile, _: &RequestContext) -> Result<(), ActionError> {
        Ok(())
    }
}

#[model(foldout_detail(["Booking", "Amounts"], folded = ["Tracking"]))]
struct FoldoutBooking {
    #[field(section = "Booking")]
    locator: String,
    hotel: String,
    partner: String,
    #[field(section = "Holder")]
    holder: String,
    phone: Option<String>,
    #[field(section = "Payments")]
    payment: String,
    #[field(section = "Amounts")]
    total: String,
    #[field(section = "Stay")]
    arrival: String,
    departure: String,
    room: String,
    board: String,
    rate: String,
    #[field(section("Tracking", panel_width = "WIDE"))]
    version: String,
}
fresh!(FoldoutBooking {
    locator = "QN29HB", hotel = "MRU01", partner = "", holder = "Giulia Keller", phone = None, payment = " ", total = "306.00 EUR",
    arrival = "2026-12-01", departure = "2026-12-05", room = "101", board = "BB", rate = "FLEX", version = "2",
});

#[ui("/conformance/foldout-detail", title = "Booking")]
#[derive(Default)]
struct FoldoutDetailView;

impl EditableView for FoldoutDetailView {
    type Record = FoldoutBooking;
    async fn load(&self, _: &RequestContext) -> Result<FoldoutBooking, ActionError> {
        Ok(FoldoutBooking::default())
    }
    async fn save(&self, _: FoldoutBooking, _: &RequestContext) -> Result<(), ActionError> {
        Ok(())
    }
}

#[ui("/conformance/collection-detail", title = "Hotels")]
#[derive(Default)]
struct HotelCollection;

impl CollectionDetail for HotelCollection {
    type Row = (&'static str, &'static str, &'static str, i64);
    async fn rows(&self, _: &str, _: &RequestContext) -> Result<Vec<Self::Row>, ActionError> {
        Ok(vec![("h1", "Mirador Palace", "Palma", 350), ("h2", "Mirador Plaza", "Madrid", 500), ("h3", "Mirador Playa", "Cancún", 420)])
    }
    fn id_of(&self, row: &Self::Row) -> String {
        row.0.into()
    }
    fn title_of(&self, row: &Self::Row) -> String {
        row.1.into()
    }
    fn caption_of(&self, row: &Self::Row) -> Option<String> {
        Some(row.2.into())
    }
    fn badges_of(&self, row: &Self::Row) -> Vec<CollectionBadge> {
        vec![CollectionBadge::new(format!("{} rooms", row.3))]
    }
    fn detail(&self, row: &Self::Row) -> Component {
        Text::new(row.1).into()
    }
}

struct Entry {
    id: &'static str,
    title: &'static str,
    caption: Option<&'static str>,
    children: Vec<Entry>,
}

fn entry(id: &'static str, title: &'static str, children: Vec<Entry>) -> Entry {
    Entry { id, title, caption: None, children }
}

#[ui("/conformance/collection-detail-tree", title = "Catalogue")]
#[derive(Default)]
struct CatalogueTree;

impl CollectionDetail for CatalogueTree {
    type Row = Entry;
    async fn rows(&self, _: &str, _: &RequestContext) -> Result<Vec<Entry>, ActionError> {
        let royal = Entry { caption: Some("Sea view"), ..entry("royal", "Royal suite", vec![]) };
        let suites = entry("suites", "Suites", vec![entry("junior", "Junior suite", vec![]), royal]);
        Ok(vec![
            entry("rooms", "Rooms", vec![entry("double", "Double room", vec![]), suites]),
            entry("spa", "Spa", vec![entry("massage", "Massage", vec![])]),
        ])
    }
    fn children_of<'r>(&self, row: &'r Entry) -> &'r [Entry] {
        &row.children
    }
    fn selectable(&self, row: &Entry) -> bool {
        row.children.is_empty()
    }
    fn id_of(&self, row: &Entry) -> String {
        row.id.into()
    }
    fn title_of(&self, row: &Entry) -> String {
        row.title.into()
    }
    fn caption_of(&self, row: &Entry) -> Option<String> {
        row.caption.map(String::from)
    }
    fn detail(&self, row: &Entry) -> Component {
        Text::new(row.title).into()
    }
}

/// What a step declares (Java's RulesWizard): rules, a veto, a button of its own and one of the page.
#[ui("/conformance/wizard-rules", title = "Rules")]
struct RulesWizard {
    #[field(step = 1)]
    kind: String,
    #[field(required, hidden = "state.kind != 'x'", step = 1)]
    reason: String,
    #[field(disabled = "state.kind == 'x'", step = 1)]
    code: String,
    #[field(step = 1)]
    check: Component,
    #[field(step = 2)]
    city: String,
    #[field(step = 3)]
    reference: String,
}
fresh!(RulesWizard { kind = "", reason = "", code = "", check = Button::new("Check it", "checkIt"), city = "", reference = "" });

impl Wizard for RulesWizard {
    fn step_title(&self, step: i64) -> Option<String> {
        ["First", "Where", "Thanks"].get(step as usize - 1).map(|t| t.to_string())
    }
    fn before_step(&mut self, _from: i64, _to: i64) -> Option<Effect> {
        (self.kind == "stay").then_some(Effect::Refresh)
    }
}

#[actions]
impl RulesWizard {
    #[action]
    fn check_it(&self) -> Message {
        Message::success(format!("Checked {}", self.kind))
    }
    #[toolbar(label = "Help")]
    fn help(&self) -> Message {
        Message::success("Help is on the way")
    }
    #[wizard_completion("Join")]
    fn join(&self) {}
}
