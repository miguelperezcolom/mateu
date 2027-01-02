//! What methods do: buttons, effects, errors and triggers.

use mateu::component::ActionItem;
use mateu::prelude::*;

/// A page with a name, as the pages about something else are.
macro_rules! named {
    ($page:ident) => {
        fresh!($page { name = "Ada" });
    };
}

#[ui("/conformance/fab", title = "Fab page")]
struct FabPage {
    name: String,
}
named!(FabPage);

#[actions]
impl FabPage {
    #[fab("vaadin:plus", "Add")]
    fn add(&self) -> Message {
        Message::new("Added")
    }
}

#[ui("/conformance/fab-style", title = "Fab page")]
struct StyledFabPage {
    name: String,
}
named!(StyledFabPage);

#[actions]
impl StyledFabPage {
    #[fab("vaadin:edit", button_style = "secondary")]
    fn edit(&self) {}
}

#[ui("/conformance/auto-save", title = "Settings", auto_save("persist", debounce_millis = 500))]
struct AutoSaveForm {
    nickname: String,
    newsletter: Option<bool>,
}
fresh!(AutoSaveForm { nickname = "ada", newsletter = None::<bool> });

#[actions]
impl AutoSaveForm {
    #[handler]
    fn persist(&self) -> Message {
        Message::new("Saved")
    }
}

#[ui(
    "/conformance/triggers",
    title = "Triggers",
    trigger("OnLoad", "refresh", timeout_millis = 5000, times = 0, background = true),
    trigger("OnSuccess", "reload", called_action = "save"),
    trigger("OnError", "notify_failure", called_action = "save"),
    trigger("OnValueChange", "recalculate", property_name = "quantity"),
    subscribe_to("order-saved", "reload")
)]
struct TriggersForm {
    quantity: i64,
}
fresh!(TriggersForm { quantity = 1 });

#[actions]
impl TriggersForm {
    #[action]
    fn refresh(&self) {}
    #[action]
    fn reload(&self) {}
    #[action]
    fn save(&self) {}
    #[action]
    fn notify_failure(&self) {}
    #[action]
    fn recalculate(&self) {}
}

#[ui("/conformance/page-toolbar", title = "Page toolbar")]
struct PageToolbarForm {
    name: String,
}
named!(PageToolbarForm);

#[actions]
impl PageToolbarForm {
    #[toolbar("Publish now", button_style = "primary")]
    fn publish(&self) {}
}

#[ui("/conformance/action-effects", title = "Action effects")]
struct ActionEffectsPage {
    name: String,
}
named!(ActionEffectsPage);

#[actions]
impl ActionEffectsPage {
    #[action]
    async fn confirm(&self) -> Vec<Effect> {
        vec![
            Message::new("Saved").title("Done").duration(4000).into(),
            Message::error("Could not notify the warehouse").title("Warehouse").duration(4000).position("middle").into(),
            Effect::navigate("/conformance/simple-form"),
        ]
    }
}

#[ui("/conformance/focus-command", title = "Till")]
struct FocusTill {
    product: String,
    amount: i64,
}
fresh!(FocusTill { product = "Coffee", amount = 1 });

#[actions]
impl FocusTill {
    #[action]
    fn add_line(&self) -> Vec<Effect> {
        vec![Message::success("Line added").into(), UiCommand::focus("amount").into()]
    }
}

#[ui("/conformance/drawer", title = "Drawer")]
struct DrawerPage {
    name: String,
}
named!(DrawerPage);

#[actions]
impl DrawerPage {
    #[action]
    fn open_details(&self) -> Drawer {
        Drawer::new("Details", Text::new("Nothing to edit here")).subtitle("Read only").position("end")
    }
}

fn item(label: &str, id: &str) -> wire::ActionPanelItemDto {
    wire::ActionPanelItemDto::new().label(label).action_id(id)
}

fn category(title: &str, actions: Vec<wire::ActionPanelItemDto>) -> wire::ActionPanelCategoryDto {
    wire::ActionPanelCategoryDto::new().title(title).actions(actions)
}

#[ui("/conformance/action-panel-overlay", title = "Order")]
struct ActionPanelOverlayPage {
    code: String,
}
fresh!(ActionPanelOverlayPage { code = "O-1001" });

#[actions]
impl ActionPanelOverlayPage {
    #[action]
    fn actions(&self) -> ActionPanel {
        ActionPanel::new(vec![
            category("View", vec![item("Notes", "notes").count(3), item("Payments", "payments")]),
            category("Go to", vec![item("Customer", "customer")]),
        ])
        .label("Order O-1001")
        .hide_unpopulated_toggle(true)
    }
}

#[ui("/conformance/action-panel-inline", title = "Customer")]
#[derive(Default)]
struct LinkCloudPage {}

impl Page for LinkCloudPage {
    fn component(&self) -> Option<Component> {
        let refunds = item("Refunds", "open").parameters([("what".to_string(), "refunds".into())]).disabled(true);
        let panel = ActionPanel::new(vec![
            category("Activity", vec![item("Notes", "notes").count(3), item("Changes", "changes")]),
            category("Billing", vec![item("Payments", "payments").populated(true), refunds]),
        ]);
        Some(panel.id("related").label("Related").shortcut("ctrl+i").inline(true).columns(4).hide_unpopulated_toggle(true).into())
    }
}

#[ui("/conformance/dialog-placement", title = "Dialog placement")]
struct DialogPlacementPage {
    name: String,
}
named!(DialogPlacementPage);

#[actions]
impl DialogPlacementPage {
    #[action]
    fn open_notes(&self) -> Dialog {
        Dialog::new("Notes", Text::new("Free text"))
            .top("4rem")
            .left("2rem")
            .draggable(true)
            .resizable(true)
            .width("30rem")
            .height("20rem")
            .modeless(true)
            .close_button_on_header(true)
    }
}

#[ui("/conformance/action-extras", title = "Action extras")]
struct ActionExtrasPage {
    name: String,
}
named!(ActionExtrasPage);

#[actions]
impl ActionExtrasPage {
    #[action(
        sse = true,
        background = true,
        confirmation_required = true,
        confirmation_title = "Delete?",
        confirmation_message = "It cannot be undone",
        confirmation_text = "Delete",
        confirmation_denial_text = "Keep",
        href = "https://mateu.io",
        js = "console.log('hi')",
        custom_event = "order-picked",
        busy_label = "Working…"
    )]
    fn act(&self) -> Message {
        Message::new("Done")
    }
}

#[ui("/conformance/rejected-save", title = "Rejected save")]
#[derive(Default)]
struct RejectedSaveForm {
    #[field(required)]
    name: Option<String>,
}

#[actions]
impl RejectedSaveForm {
    #[button]
    fn save(&self) -> Message {
        Message::new("Saved")
    }
}

#[ui("/conformance/error-boundary", title = "Error boundary")]
struct FailingActionPage {
    name: String,
}
named!(FailingActionPage);

#[actions]
impl FailingActionPage {
    #[action]
    fn explode(&self) -> Result<Message, std::io::Error> {
        Err(std::io::Error::other("database is down at db-01"))
    }
}

#[ui("/conformance/field-actions", title = "Field actions")]
struct FieldActionsForm {
    #[field(field_action("review", "Review", "vaadin:eye"), field_action("clean_up"))]
    description: String,
    note: String,
}
fresh!(FieldActionsForm { description = "Draft", note = "" });

#[actions]
impl FieldActionsForm {
    #[handler]
    fn review(&self, event: Event) -> Message {
        let (field, language) = (event.field_id.unwrap_or_default(), event.language.unwrap_or_default());
        let value = event.value.as_str().unwrap_or_default();
        Message::new(format!("{field} | {value} | {language} | {}", event.trigger)).title("Review").duration(4000)
    }
    #[handler]
    fn clean_up(&mut self) {
        self.description.clear();
    }
}

#[ui("/conformance/button-groups")]
#[derive(Default)]
struct ButtonGroupsPage {}

impl Page for ButtonGroupsPage {
    fn component(&self) -> Option<Component> {
        let button = |label: &str, id: &str| Button::new(label, id);
        let form = Form::new("Button groups")
            .toolbar(parts![
                button("Publish", "publish").button_style("primary").split_with([button("Schedule", "schedule")]),
                Button::group("More", [button("Print", "print"), button("Duplicate", "duplicate")]),
            ])
            .content(parts![
                button("Save", "save").split_with([button("Save as draft", "saveDraft")]),
                Button::group("Export", [button("CSV", "exportCsv"), button("PDF", "exportPdf")]),
            ]);
        Some(form.into())
    }
    fn component_style(&self) -> Option<String> {
        None
    }
}

#[ui("/conformance/action-tree")]
#[derive(Default)]
struct ActionTreePage {}

impl Page for ActionTreePage {
    fn component(&self) -> Option<Component> {
        let button = |label: &str, id: &str| Button::new(label, id);
        let documents = Button::group(
            "Documents",
            [
                ActionItem::from(button("Invoice", "invoice").enabled_when("state.status == 'OPEN'").disabled_reason("Only open orders can be invoiced")),
                Button::group("Print", [button("Labels", "printLabels"), button("Delivery note", "printNote")]).into(),
                ActionItem::section("Export", [button("CSV", "exportCsv"), button("PDF", "exportPdf").confirm("Export ${state.code} as PDF?")]),
                ActionItem::Separator,
                button("Archive", "archive").visible_when("appState.role === 'admin'").into(),
            ],
        );
        let delete = button("Delete", "delete")
            .color("error")
            .enabled_when("selectionCount >= 1")
            .disabled_reason("Select at least one row")
            .confirm("Delete ${selectionCount} rows?");
        let save = button("Save", "save").split_with([ActionItem::section("Close", [button("Save and close", "saveAndClose")])]);
        Some(Form::new("Orders").toolbar(parts![documents, delete]).content(parts![save]).into())
    }
    fn component_style(&self) -> Option<String> {
        None
    }
}

macro_rules! echoes {
    ($page:ident: $($method:ident)*) => {
        #[actions]
        impl $page {
            $(#[action]
            fn $method(&self) -> Message {
                Message::new(stringify!($method))
            })*
        }
    };
}
echoes!(ActionTreePage: invoice print_labels print_note export_csv export_pdf archive delete save save_and_close);

#[model]
#[derive(Clone)]
struct OrderLine {
    sku: String,
    product: String,
    quantity: i64,
}
fresh!(OrderLine { sku = "", product = "", quantity = 0 });

/// A dense header over the lines of an order, with the actions on the selected ones over them.
#[ui("/conformance/dense-header-bulk-bar", title = "Order A-1001")]
struct DenseHeaderOrder {
    #[field(section("Order", dense = true))]
    number: String,
    customer: String,
    status: String,
    currency: String,
    warehouse: String,
    #[field(label = "Sales rep")]
    sales_rep: String,
    #[field(section = "Lines", read_only)]
    lines: Vec<OrderLine>,
}
fresh!(DenseHeaderOrder {
    number = "A-1001",
    customer = "Northwind",
    status = "OPEN",
    currency = "EUR",
    warehouse = "Madrid",
    sales_rep = "Ana",
    lines = [("L1", "Desk", 2), ("L2", "Chair", 4), ("L3", "Lamp", 1)]
        .map(|(sku, product, quantity)| OrderLine { sku: sku.into(), product: product.into(), quantity }),
});

#[actions]
impl DenseHeaderOrder {
    #[button(for_grid = "lines", order = 1, selection = "many")]
    fn confirm_lines(&self, Selected(lines): Selected<OrderLine>) -> Message {
        Message::success(format!("Confirmed {}", lines.iter().map(|l| l.sku.as_str()).collect::<Vec<_>>().join(", ")))
    }
    #[button(for_grid = "lines", order = 2, selection = "many", confirm = "Cancel ${selectionCount} lines?")]
    fn cancel_lines(&self, Selected(lines): Selected<OrderLine>) -> Message {
        Message::success(format!("Cancelled {} lines", lines.len()))
    }
    #[button(for_grid = "lines", group = "More", order = 3, selection = "one")]
    fn split_line(&self, Selected(lines): Selected<OrderLine>) -> Message {
        Message::success(format!("Split {}", lines[0].sku))
    }
    #[button(for_grid = "lines", group = "More", order = 4)]
    fn duplicate_lines(&self, Selected(lines): Selected<OrderLine>) -> Message {
        Message::success(format!("Duplicated {} lines", lines.len()))
    }
}

cases! {
    "focus-command" => FocusTill,
    "fab" => FabPage,
    "fab-style" => StyledFabPage,
    "auto-save" => AutoSaveForm,
    "triggers" => TriggersForm,
    "page-toolbar" => PageToolbarForm,
    "action-effects" => ActionEffectsPage,
    "drawer" => DrawerPage,
    "action-panel-overlay" => ActionPanelOverlayPage,
    "action-panel-inline" => LinkCloudPage,
    "dialog-placement" => DialogPlacementPage,
    "action-extras" => ActionExtrasPage,
    "rejected-save" => RejectedSaveForm,
    "error-boundary" => FailingActionPage,
    "field-actions" => FieldActionsForm,
    "field-action-run" => FieldActionsForm,
    "button-groups" => ButtonGroupsPage,
    "action-tree" => ActionTreePage,
    "action-tree-refused" => ActionTreePage,
    "dense-header-bulk-bar" => DenseHeaderOrder,
    "dense-header-bulk-bar-action" => DenseHeaderOrder,
    "dense-header-bulk-bar-refused" => DenseHeaderOrder,
}
