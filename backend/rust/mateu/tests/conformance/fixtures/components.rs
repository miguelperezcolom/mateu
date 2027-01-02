//! Pages built in code.

use mateu::prelude::*;
use serde_json::json;

/// `drawn!(Page => component)`: a page whose content is a component, with no style of its own.
macro_rules! drawn {
    ($page:ident => $component:expr) => {
        impl Page for $page {
            fn component(&self) -> Option<Component> {
                Some($component.into())
            }
            fn component_style(&self) -> Option<String> {
                None
            }
        }
    };
}

#[ui("/conformance/notice", title = "Notice")]
#[derive(Default)]
struct NoticePage {}
drawn!(NoticePage => Notice::new("2 complaints pending").theme("warning").action_label("Review").action_id("review").slim(true));

#[ui("/conformance/field-hints", title = "Field hints")]
#[derive(Default)]
struct FieldHintsPage {}
drawn!(FieldHintsPage => FormField::new("amount")
    .label("Amount")
    .data_type("number")
    .placeholder("0.00")
    .description("Including taxes")
    .autofocus(true)
    .step(0.5)
    .slider_min(10)
    .slider_max(50));

#[ui("/conformance/status-list", title = "Status list")]
#[derive(Default)]
struct StatusListPage {}

impl Page for StatusListPage {
    fn component(&self) -> Option<Component> {
        let report = wire::StatusItemDto::new()
            .id("ses")
            .icon("✓")
            .title("Traveller report")
            .description("Sent automatically on check-in")
            .status("Automatic")
            .status_color("success");
        let key = wire::StatusItemDto::new()
            .id("key")
            .icon("🔑")
            .title("Encode key card")
            .description("Digital key add-on")
            .action_label("Encode")
            .action_id("encodeKey");
        Some(StatusList::new(vec![report, key]).id("statusList").into())
    }
}

#[ui("/conformance/generic-components", title = "Components")]
#[derive(Default)]
struct GenericComponentsPage {}

fn crumb(text: &str, link: &str) -> wire::BreadcrumbDto {
    wire::BreadcrumbDto::new().text(text).link(link)
}

drawn!(GenericComponentsPage => VerticalLayout::new(parts![
    Breadcrumbs::new(vec![crumb("Home", "/"), crumb("Orders", "/orders")]).current_item_text("Order 42"),
    Icon::new("vaadin:plus-circle"),
    Notification::new("Saved", "The order was saved"),
    Element::new("order-chart").attributes(json!({"id": "chart", "kind": "bar"})).on(json!({"click": "drill"})).content("loading"),
    Tooltip::new("Total including taxes", Text::new("1250 EUR")),
    Details::new(Text::new("More"), Text::new("Delivery notes")).opened(true),
    SplitLayout::new(Text::new("Master"), Text::new("Detail")).orientation("vertical").variant("small"),
    ConfirmDialog::new("Delete order?")
        .content(Text::new("This cannot be undone"))
        .can_cancel(true)
        .confirm_text("Delete")
        .confirm_action_id("deleteOrder")
        .cancel_action_id("keepOrder"),
]));

#[ui("/conformance/more-components", title = "More components")]
#[derive(Default)]
struct MoreComponentsPage {}

fn text(text: &str) -> Text {
    Text::new(text)
}

fn entry(label: &str, path: &str) -> wire::MenuOptionDto {
    wire::MenuOptionDto::new().label(label).path(path).route(path).visible(true)
}

fn column(id: &str, label: &str, data_type: &str) -> GridColumn {
    GridColumn::new(label).id(id).data_type(data_type)
}

drawn!(MoreComponentsPage => VerticalLayout::new(parts![
    BoardLayout::new(parts![BoardLayoutRow::new(parts![
        BoardLayoutItem::new(text("Sales")).board_cols(2),
        BoardLayoutItem::new(text("Stock")).board_cols(1),
    ])])
    .id("board"),
    CarouselLayout::new(parts![text("Slide 1"), text("Slide 2")]).id("carousel").auto(true).duration(4000).dots(true).r#loop(true),
    Container::new(text("Contained")),
    FullWidth::new(text("Wide")),
    Scroller::new(text("Scrolled")).style("height: 10rem"),
    FormItem::new(parts![text("Field")]).id("item"),
    FormSubSection::new("Address", parts![text("Street")]),
    MasterDetailLayout::new(text("Master"), text("Detail")).id("md").orientation("horizontal"),
    ContextMenu::new(vec![entry("Orders", "/orders")], text("Right click me")).activate_on_left_click(true),
    Directory::new(vec![
        wire::MenuOptionDto::new().label("Sales").path("/sales").visible(true).submenus(vec![entry("Orders", "/sales/orders")]),
    ]),
    MenuBar::new(vec![entry("Home", "/home"), entry("Help", "/help")]),
    Grid::new(parts![
        column("name", "Name", "string"),
        GridGroupColumn::new("Occupancy", parts![column("adults", "Adults", "integer"), column("children", "Children", "integer")]).id("occupancy"),
    ])
    .id("grid")
    .page(json!({"content": [{"name": "Ada", "adults": 2, "children": 1}], "totalElements": 1}))
    .row_stripes(true)
    .tree(true)
    .expanded(true),
    Chat::new("/chat/sse"),
    MessageList::new(vec![wire::MessageListItemDto::new().text("Hello").user_name("Ada")]).id("messages"),
    MessageInput::new("send").id("input"),
    NotFound::new("Not here").message("That page does not exist").back_route("/").back_label("Home"),
    VirtualList::new(parts![text("Row 1"), text("Row 2")]),
    CookieConsent::new("We use cookies").dismiss("OK").position("Bottom"),
    FormEditor::new("{}"),
    Workflow::new("<bpmn/>"),
]));

#[ui("/conformance/calendar-views", title = "Restrictions")]
#[derive(Default)]
struct CalendarViewsPage {}

impl Page for CalendarViewsPage {
    fn component(&self) -> Option<Component> {
        let event = wire::CalendarEventDto::new().id("min-stay").title("Min stay 2").date("2027-03-12").action_id("openRestriction");
        let rolling = Calendar::new("2027-03-10")
            .view("rolling")
            .views(["rolling", "past", "year", "month"].map(String::from))
            .events(vec![event])
            .days(vec![wire::CalendarDayDto::new().date("2027-03-12").label("Min 2").tone("warning")])
            .day_action_id("openDay")
            .rolling_days(7)
            .past_days(14)
            .view_action_id("switchCalendarView");
        Some(Form::new("Restrictions").content(parts![rolling, Calendar::new("2027-01-01").view("year")]).into())
    }
    fn component_style(&self) -> Option<String> {
        None
    }
}

#[model]
#[derive(Clone)]
struct SupplierIsland {
    #[field(lookup)]
    supplier: String,
}
fresh!(SupplierIsland { supplier = "a2" });

impl Page for SupplierIsland {
    fn lookup_label(&self, _: &str, value: &serde_json::Value) -> Option<String> {
        (value == "a2").then(|| "Acme".into())
    }
}

#[ui("/conformance/island-data", title = "Island")]
#[derive(Default)]
struct IslandDataPage {}
drawn!(IslandDataPage => Component::view(SupplierIsland::default()));

#[ui("/conformance/fluent-crudl-options", title = "Fluent listing options")]
#[derive(Default)]
struct FluentCrudlOptionsPage {}
drawn!(FluentCrudlOptionsPage => Listing::new("orders")
    .id("orders")
    .title("Orders")
    .listing_type("card")
    .columns([json!({"id": "customer", "label": "Customer", "dataType": "string"})])
    .toolbar(parts![Button::new("Export", "export")])
    .size(3)
    .initial_page(2)
    .header(parts![Text::new("Head")])
    .footer(parts![Text::new("Foot")])
    .pre_search(parts![Text::new("Search to start")])
    .detail_path("notes")
    .use_button_for_detail(true)
    .lazy_column_rendering(true)
    .lazy_loading(true)
    .infinite_scrolling(true)
    .vaadin_grid_cell_background("#fafafa")
    .vaadin_grid_cell_padding("4px")
    .on_row_selection_changed_action_id("rowsChanged")
    .content_height("20rem")
    .search_on_enter(false)
    .auto_focus_on_search_text(false)
    .group_by("status")
    .group_actions(parts![Button::new("Close group", "closeGroup")])
    .row_status_field("status")
    .drag_type("order")
    .rows_selection_enabled(true));

/// A tree that declares nothing but its title: the title is not dropped.
#[ui("/conformance/tree-title", title = "Stock room")]
#[derive(Default)]
struct TreeTitlePage {}

impl Page for TreeTitlePage {
    fn component(&self) -> Option<Component> {
        Some(Text::new("Counted on Monday.").id("note").into())
    }
}

#[ui("/conformance/code", title = "Code")]
struct CodePage {
    file: Component,
    change: Component,
}

impl Default for CodePage {
    fn default() -> Self {
        Self {
            file: Code::new("{\n  \"hotel\": \"${state.hotel} <b>\"\n}\n")
                .id("file")
                .file_name("src/rates.json")
                .line_numbers(true)
                .first_line(41)
                .line_action_id("comment")
                .into(),
            change: Code::new("rooms: 125\n").id("change").language("yaml").before("rooms: 120\n").wrap_lines(true).into(),
        }
    }
}

#[actions]
impl CodePage {
    #[action]
    fn comment(&self) -> Message {
        Message::success("ok")
    }
}

#[ui("/conformance/code-review", title = "Code review")]
struct CodeReviewPage {
    comment: String,
}

impl Default for CodeReviewPage {
    fn default() -> Self {
        Self { comment: "Why?".into() }
    }
}

impl Page for CodeReviewPage {
    fn component(&self) -> Option<Component> {
        let comment = wire::CommentDto::new().author("Ana").text("Since when?");
        let thread = Component::from(wire::CommentThreadDto::new().comments(vec![comment])).id("thread");
        let draft = VerticalLayout::new(parts![
            // (0: Java's builder says no column count nor slider bound)
            FormField::new("comment").label("Comment").data_type("string").stereotype("textarea").options_columns(0).slider_max(0),
            Button::new("Add", "add")
        ])
        .id("draft");
        let notes = vec![
            CodeNote::new(2).end_line(3).side("after").content(thread),
            CodeNote::new(1).end_line(1).side("before").content(draft),
            CodeNote::new(1),
        ];
        let code = Code::new("rooms: 125\nbar: true\nspa: true\n").id("change").before("rooms: 120\nbar: true\n");
        Some(code.side_by_side(true).line_action_id("note").notes(notes).into())
    }
}

#[actions]
impl CodeReviewPage {
    #[action]
    fn note(&self) {}
    #[action]
    fn add(&self) {}
}

#[ui("/conformance/conversation", title = "Conversation")]
struct ConversationPage {
    talk: Component,
}

impl Default for ConversationPage {
    fn default() -> Self {
        let mine = MessageListItem::new("Plan my week", "You").id("q1").mine(true).actions(parts![Button::new("Edit", "edit").id("edit")]);
        let answer = MessageListItem::new("${state.answer}", "Assistant").content(parts![Text::new("A chart")]).writing(true);
        let input = MessageInput::new("send").placeholder("Ask").attachments(true).busy(true).stop_action_id("stop");
        Self { talk: MessageList::new(vec![mine, answer]).id("talk").empty_text("Ask me").input(input).into() }
    }
}

#[actions]
impl ConversationPage {
    #[action]
    fn send(&self) -> Message {
        Message::success("ok")
    }
    #[action]
    fn stop(&self) -> Message {
        Message::success("ok")
    }
    #[action]
    fn edit(&self) -> Message {
        Message::success("ok")
    }
}

#[ui("/conformance/side-panel", title = "Side panel")]
struct SidePanelPage {
    split: Component,
}

impl Default for SidePanelPage {
    fn default() -> Self {
        let input = MessageInput::new("ask").id("box").text("Where is it?");
        let split = SplitLayout::new(Text::new("Trip to Rome"), input).id("split").master_width("18rem").master_label("Conversations");
        Self { split: split.into() }
    }
}

#[actions]
impl SidePanelPage {
    #[action]
    fn ask(&self) -> Message {
        Message::success("ok")
    }
}

#[ui("/conformance/planning-hours", title = "Planning by hours")]
struct PlanningHoursPage {
    board: Component,
}

impl Default for PlanningHoursPage {
    fn default() -> Self {
        let board = PlanningBoard::new("2027-01-04")
            .id("board")
            .slot_minutes(30)
            .day_start("06:00")
            .day_end("22:00")
            .resources(vec![wire::PlanningResourceDto::new().id("v1").label("Van 1").group("Vans")])
            .blocks(vec![PlanningBlock::new("t1", "v1", "2027-01-04").start_time("08:10").end_time("08:55").label("Transfer")])
            .move_action_id("move");
        Self { board: board.into() }
    }
}

#[actions]
impl PlanningHoursPage {
    #[action]
    fn r#move(&self) -> Message {
        Message::success("ok")
    }
}

#[ui("/conformance/kanban-column-limit", title = "Board")]
struct LimitedBoard {
    board: Component,
}

impl Default for LimitedBoard {
    fn default() -> Self {
        let column = |id: &str, title: &str| wire::KanbanColumnDto::new().id(id).title(title).cards(vec![]);
        Self { board: wire::KanbanDto::new().columns(vec![column("doing", "Doing").limit(1), column("done", "Done")]).into() }
    }
}

#[ui("/conformance/chart", title = "Chart")]
struct ChartPage {
    by_age: Component,
}

impl Default for ChartPage {
    fn default() -> Self {
        let owed = wire::ChartDatasetDto::new().label("Owed").data(vec![1400.0, 300.5]);
        let data = wire::ChartDataDto::new().labels(["Not due", "Late"].map(String::from)).datasets(vec![owed]);
        Self { by_age: wire::ChartDto::new().chart_type(wire::ChartTypeDto::Bar).chart_data(data).action_id("open").into() }
    }
}

#[actions]
impl ChartPage {
    #[action]
    fn open(&self) -> Message {
        Message::success("ok")
    }
}

#[ui("/conformance/field-errors", title = "Field errors")]
struct FieldErrorsPage {
    email: String,
    code: String,
}

impl Default for FieldErrorsPage {
    fn default() -> Self {
        Self { email: "ada@example.com".into(), code: "X1".into() }
    }
}

#[actions]
impl FieldErrorsPage {
    #[action]
    fn create(&self) -> Message {
        Message::invalid("email", "That email is already used").with_field_error("code", "Unknown code")
    }
}

cases! {
    "chart" => ChartPage,
    "field-errors" => FieldErrorsPage,
    "side-panel" => SidePanelPage,
    "planning-hours" => PlanningHoursPage,
    "conversation" => ConversationPage,
    "code-review" => CodeReviewPage,
    "code" => CodePage,
    "tree-title" => TreeTitlePage,
    "kanban-column-limit" => LimitedBoard,
    "notice" => NoticePage,
    "field-hints" => FieldHintsPage,
    "status-list" => StatusListPage,
    "generic-components" => GenericComponentsPage,
    "more-components" => MoreComponentsPage,
    "calendar-views" => CalendarViewsPage,
    "island-data" => IslandDataPage,
    "fluent-crudl-options" => FluentCrudlOptionsPage,
}
