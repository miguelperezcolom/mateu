//! Lists: CRUDs, listings, matrices, subresources and routed tabs.

use backoffice::*;
use mateu::prelude::*;
use matrices::*;

fn say<T: ToString>(value: T) -> String {
    value.to_string()
}

/// A CRUD over records that never change.
macro_rules! crud_over {
    ($crud:ident, $row:ident, $rows:expr $(, { $($more:tt)* })?) => {
        impl Crud for $crud {
            type Row = $row;
            async fn fetch(&self, _: &str) -> Result<Vec<$row>, ActionError> {
                Ok($rows)
            }
            async fn get(&self, id: &str) -> Result<Option<$row>, ActionError> {
                Ok($rows.into_iter().find(|r: &$row| r.id == id))
            }
            async fn save(&self, _: $row) -> Result<(), ActionError> {
                Ok(())
            }
            async fn delete(&self, _: &str) -> Result<(), ActionError> {
                Ok(())
            }
            $($($more)*)?
        }
    };
}

/// A listing of rows it has at hand, as one page of all of them (`page`) or for the framework to page (`all`).
macro_rules! listing_over {
    ($listing:ident, $row:ty, $filters:ty, $kind:ident $rows:expr $(, { $($more:tt)* })?) => {
        impl List for $listing {
            type Row = $row;
            type Filters = $filters;
            async fn search(&self, _: Query<$filters>) -> Result<Found<$row>, ActionError> {
                let rows: Vec<$row> = $rows;
                Ok(listing_over!(@$kind rows))
            }
            $($($more)*)?
        }
    };
    (@all $rows:ident) => { $rows.into() };
    (@page $rows:ident) => {{
        let count = $rows.len();
        Found::page($rows, count).page_size(count)
    }};
}

/// The text of a record, or what a new one is called.
macro_rules! named {
    ($row:ident, $field:ident, $new:literal) => {
        impl std::fmt::Display for $row {
            fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
                f.write_str(if self.$field.trim().is_empty() { $new } else { &self.$field })
            }
        }
    };
}

#[derive(Choices, Clone, Copy, Default)]
enum ProductStatus {
    #[default]
    #[choice("Available")]
    Available,
    #[choice("OutOfStock")]
    OutOfStock,
    #[choice("Discontinued")]
    Discontinued,
}

#[model(confirm_on_navigation_if_dirty)]
#[derive(Default)]
struct Product {
    id: String,
    name: String,
    price: f64,
    status: ProductStatus,
}
named!(Product, name, "New product");

fn products() -> Vec<Product> {
    let of = |id, name, price, status| Product { id: say(id), name: say(name), price, status };
    vec![
        of("P-001", "Espresso machine", 249.0, ProductStatus::Available),
        of("P-002", "Coffee grinder", 89.5, ProductStatus::Available),
        of("P-003", "Milk frother", 39.9, ProductStatus::OutOfStock),
    ]
}

#[ui("/conformance/crud", title = "Products")]
#[derive(Default)]
struct ProductsCrud;
crud_over!(ProductsCrud, Product, products());

#[ui("/conformance/crud-in-place", title = "Products", record_page(edit_in_place = true))]
#[derive(Default)]
struct InPlaceProductsCrud;
crud_over!(InPlaceProductsCrud, Product, products());

#[ui("/conformance/view-toolbar-button", title = "Products")]
#[derive(Default)]
struct ProductsWithViewButton;
crud_over!(ProductsWithViewButton, Product, products());

#[actions]
impl ProductsWithViewButton {
    #[view_toolbar_button(confirmation_required = true)]
    fn discontinue(&self) -> Message {
        Message::new("Discontinued")
    }
}

#[ui("/conformance/bulk-actions", title = "Products")]
#[derive(Default)]
struct BulkProductsCrud;
crud_over!(BulkProductsCrud, Product, products());

#[actions]
impl BulkProductsCrud {
    #[list_toolbar_button("Discontinue", confirmation_required = true)]
    #[toolbar(button_style = "secondary", color = "error", size = "small", order = 10)]
    #[action(
        confirmation_title = "Discontinue products",
        confirmation_message = "The selected products leave the catalogue.",
        confirmation_text = "Discontinue them",
        confirmation_denial_text = "Keep them"
    )]
    fn discontinue(&self, products: Selected<Product>) -> Message {
        Message::new(format!("{} discontinued", products.0.len()))
    }

    #[list_toolbar_button("Refresh prices", rows_selected_required = false)]
    #[toolbar(order = 1)]
    fn refresh_prices(&self) -> Message {
        Message::new("Prices refreshed")
    }
}

#[model]
#[derive(Default)]
struct Book {
    id: String,
    title: String,
    pages: i64,
}

#[model]
#[derive(Default)]
struct BookFilters {
    title: Option<String>,
    classic: bool,
}

fn books() -> Vec<Book> {
    let of = |id, title, pages| Book { id: say(id), title: say(title), pages };
    vec![of("b1", "El Quijote", 863), of("b2", "Rayuela", 600)]
}

#[ui("/conformance/listing-filters", title = "Books", page_size = 50)]
#[derive(Default)]
struct FilteredBooks;
listing_over!(FilteredBooks, Book, BookFilters, all books(), {
    fn searchable(&self) -> bool {
        true
    }
});

#[ui("/conformance/hero-search-filters", title = "Books")]
#[derive(Default)]
struct HeroBooks;
listing_over!(HeroBooks, Book, BookFilters, all books(), {
    fn hero(&self) -> Option<Hero> {
        Some(Hero { title: say("Find a book"), subtitle: Some(say("Search the catalogue")), image: None })
    }
});

#[ui("/conformance/bulk-actions-listing", title = "Books")]
#[derive(Default)]
struct BulkBooks;
listing_over!(BulkBooks, Book, NoFilters, all books());

#[actions]
impl BulkBooks {
    #[list_toolbar_button("Withdraw", confirmation_required = true)]
    #[toolbar(button_style = "secondary", color = "error", size = "small", order = 10)]
    #[action(
        confirmation_title = "Withdraw books",
        confirmation_message = "The selected books leave the shelves.",
        confirmation_text = "Withdraw them",
        confirmation_denial_text = "Keep them"
    )]
    fn withdraw(&self, books: Selected<Book>) -> Message {
        Message::new(format!("{} withdrawn", books.0.len()))
    }
}

#[ui("/conformance/bulk-bar-listing", title = "Books")]
#[derive(Default)]
struct BulkBarBooks;
listing_over!(BulkBarBooks, Book, NoFilters, all books(), {
    fn look(&self) -> ListLook {
        ListLook { bulk_bar: true, ..ListLook::default() }
    }
});

#[actions]
impl BulkBarBooks {
    #[list_toolbar_button(selection = "many")]
    fn archive(&self, books: Selected<Book>) -> Message {
        Message::success(format!("{} archived", books.0.len()))
    }
}

#[ui("/conformance/bulk-actions-unlabeled", title = "Books")]
#[derive(Default)]
struct UnlabeledBulkBooks;
listing_over!(UnlabeledBulkBooks, Book, NoFilters, all books());

#[actions]
impl UnlabeledBulkBooks {
    #[list_toolbar_button]
    fn mark_read(&self, books: Selected<Book>) -> Message {
        Message::new(format!("{} marked", books.0.len()))
    }
}

#[ui("/conformance/listing-navigable", title = "Books")]
#[derive(Default)]
struct NavigableBooks;
listing_over!(NavigableBooks, Book, NoFilters, all books());
impl Navigable for NavigableBooks {
    type Detail = Book;
    async fn view(&self, _: &str) -> Result<Option<Book>, ActionError> {
        Ok(books().into_iter().next())
    }
}

#[ui("/conformance/listing-own-actions", title = "Books")]
struct OwnActionBooks {
    #[field(kpi = "On loan")]
    on_loan: i64,
}
impl Default for OwnActionBooks {
    fn default() -> Self {
        Self { on_loan: 2 }
    }
}
listing_over!(OwnActionBooks, Book, NoFilters, all books());
impl Navigable for OwnActionBooks {
    type Detail = Book;
    async fn view(&self, _: &str) -> Result<Option<Book>, ActionError> {
        Ok(books().into_iter().next())
    }
}
#[actions]
impl OwnActionBooks {
    #[toolbar]
    fn stocktake(&self) -> Message {
        Message::success("Counted")
    }
}

#[model]
struct OverdueStay {
    id: String,
    guest: String,
}
fresh!(OverdueStay { id = "1", guest = "Ann" });
impl std::fmt::Display for OverdueStay {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "Stay {}", self.id)
    }
}
impl Page for OverdueStay {
    fn banners(&self) -> Option<Vec<PageBanner>> {
        Some(vec![PageBanner::new("WARNING", "Overdue").description("Since May")])
    }
}

#[actions]
impl OverdueStay {
    #[button]
    fn pay(&self) -> Message {
        Message::new(format!("paid {}", self.guest))
    }
    #[toolbar]
    fn send(&self) -> Message {
        Message::new(format!("sent {}", self.guest))
    }
}

#[ui("/conformance/record-page-banner-buttons", title = "Stays")]
#[derive(Default)]
struct OverdueStays;
listing_over!(OverdueStays, Book, NoFilters, all books());
impl Navigable for OverdueStays {
    type Detail = OverdueStay;
    async fn view(&self, _: &str) -> Result<Option<OverdueStay>, ActionError> {
        Ok(Some(OverdueStay::default()))
    }
}

#[ui("/conformance/split-listing", title = "Books", split_crud)]
#[derive(Default)]
struct SplitBooks;
listing_over!(SplitBooks, Book, NoFilters, all books());
impl Navigable for SplitBooks {
    type Detail = Book;
    async fn view(&self, _: &str) -> Result<Option<Book>, ActionError> {
        Ok(books().into_iter().next())
    }
}

#[ui("/conformance/listing-navigable-header", title = "Books")]
#[derive(Default)]
struct NavigableBooksWithHeader;
listing_over!(NavigableBooksWithHeader, Book, NoFilters, all books());
impl Navigable for NavigableBooksWithHeader {
    type Detail = Book;
    async fn view(&self, _: &str) -> Result<Option<Book>, ActionError> {
        Ok(books().into_iter().next())
    }
}
impl Page for NavigableBooksWithHeader {
    fn subtitle(&self) -> Option<String> {
        Some("Two on loan".into())
    }
    fn banners(&self) -> Option<Vec<PageBanner>> {
        Some(vec![PageBanner::new("INFO", "Stocktaking").description("On Friday")])
    }
}

#[derive(Choices, Clone, Copy, Default)]
enum Tone {
    #[default]
    #[choice("calm")]
    Calm,
    #[choice("loud")]
    Loud,
}

#[model]
#[derive(Default)]
struct Measurement {
    label: String,
    count: i64,
    amount: f64,
    active: bool,
    #[field(date)]
    day: Option<String>,
    #[field(date_time)]
    at: Option<String>,
    tone: Tone,
}

#[ui("/conformance/listing-columns", title = "Measurements")]
#[derive(Default)]
struct MeasurementsListing;
listing_over!(MeasurementsListing, Measurement, NoFilters, all vec![]);

#[model]
#[derive(Default)]
struct Sale {
    id: String,
    #[field(group_by)]
    region: String,
    #[field(aggregate = "sum")]
    amount: f64,
    #[field(aggregate = "count")]
    invoice: Option<String>,
}

fn sales() -> Vec<Sale> {
    let of = |id, region, amount, invoice| Sale { id: say(id), region: say(region), amount, invoice: Some(say(invoice)) };
    vec![of("1", "North", 100.0, "F-1"), of("2", "South", 50.0, "F-2"), of("3", "North", 25.0, "F-3")]
}

#[ui("/conformance/crud-grouped", title = "Sales")]
#[derive(Default)]
struct SalesCrud;
crud_over!(SalesCrud, Sale, sales());

#[model]
#[derive(Default)]
struct Employee {
    id: String,
    #[field(main_filter)]
    name: String,
    #[field(hidden_in_list)]
    notes: String,
    #[field(hidden_in_view)]
    salary_band: String,
    #[field(hidden_in_editor)]
    created_by: String,
    #[field(hidden_in_create)]
    code: String,
}
named!(Employee, name, "New employee");

fn employees() -> Vec<Employee> {
    let of = |[id, name, notes, salary_band, created_by, code]: [&str; 6]| Employee {
        id: say(id),
        name: say(name),
        notes: say(notes),
        salary_band: say(salary_band),
        created_by: say(created_by),
        code: say(code),
    };
    vec![of(["E-1", "Ada", "Likes tea", "B2", "admin", "ADA"]), of(["E-2", "Grace", "Navy", "B3", "admin", "GRC"])]
}

#[ui("/conformance/crud-hidden-in", title = "Employees")]
#[derive(Default)]
struct EmployeesCrud;
crud_over!(EmployeesCrud, Employee, employees());

#[model]
#[derive(Default)]
struct Seat {
    id: String,
    name: String,
    #[field(hidden_in_create, min(100), max(999))]
    code: Option<i64>,
    #[field(hidden_in_editor, min(1), max(9))]
    quota: Option<i64>,
}
named!(Seat, name, "New seat");

#[ui("/conformance/crud-hidden-constraints", title = "Seats")]
#[derive(Default)]
struct SeatsCrud;
crud_over!(SeatsCrud, Seat, vec![Seat { id: say("S-1"), name: say("Front"), code: Some(101), quota: Some(2) }]);

#[model]
struct SupplierInfo {
    name: String,
    email: String,
}
fresh!(SupplierInfo { name = "Acme", email = "sales@acme.test" });

#[actions]
impl SupplierInfo {
    #[toolbar]
    #[action]
    #[shortcut("ctrl+alt+v")]
    fn verify(&self) -> Message {
        Message::success(format!("Verified {}", self.name))
    }

    #[button]
    fn contact(&self) -> Message {
        Message::success(format!("Contacting {}", self.email))
    }
}

#[model]
#[derive(Default)]
struct PurchaseOrder {
    id: String,
    reference: String,
    supplier: SupplierInfo,
}
named!(PurchaseOrder, reference, "");

#[ui("/conformance/crud-nested", title = "Purchase orders")]
#[derive(Default)]
struct PurchaseOrdersCrud;
crud_over!(PurchaseOrdersCrud, PurchaseOrder, vec![PurchaseOrder { id: say("PO-1"), reference: say("Q3 restock"), ..PurchaseOrder::default() }]);

#[model]
#[derive(Default)]
struct Case {
    id: String,
    #[field(generated_value)]
    reference: String,
    #[field(editable_only_when_creating)]
    code: String,
    title: String,
}
named!(Case, title, "New case");

#[ui("/conformance/crud-generated", title = "Cases")]
#[derive(Default)]
struct CasesCrud;
crud_over!(CasesCrud, Case, vec![Case { id: say("T-001"), reference: say("T-001"), code: say("INC"), title: say("Printer jam") }], {
    fn new_record(&self) -> Case {
        Case { reference: say("T-100"), ..Case::default() }
    }
});

#[model]
#[derive(Default)]
struct Shipment {
    #[field(priority(1, true))]
    code: String,
    #[field(column_width = "9rem")]
    carrier: String,
    #[field(line = 2)]
    destination: String,
    #[field(field_style = "color: grey;")]
    notes: String,
    #[field(tooltip = "notes")]
    state: String,
}

#[ui("/conformance/listing-column-options", title = "Shipments")]
#[derive(Default)]
struct ShipmentsListing;
listing_over!(ShipmentsListing, Shipment, NoFilters, all vec![]);

#[model]
#[derive(Default)]
struct Ticket {
    id: String,
    #[field(status([("OPEN", "WARNING"), ("DONE", "SUCCESS")], "NONE"))]
    state: String,
    #[field(mapped_value([("H", "High"), ("L", "Low")], "Normal"))]
    urgency: String,
}

#[ui("/conformance/listing-mapped-values", title = "Tickets")]
#[derive(Default)]
struct TicketsListing;
listing_over!(TicketsListing, Ticket, NoFilters, page {
    let of = |id, state, urgency| Ticket { id: say(id), state: say(state), urgency: say(urgency) };
    vec![of("t1", "OPEN", "H"), of("t2", "DONE", "X")]
});

#[model]
#[derive(Default)]
struct PriceRow {
    id: String,
    product: String,
}

#[ui("/conformance/audit-history", title = "Prices")]
#[derive(Default)]
struct AuditedPrices;
listing_over!(AuditedPrices, PriceRow, NoFilters, page vec![PriceRow { id: say("p1"), product: say("Coffee") }]);

impl Audited for AuditedPrices {
    async fn history(&self, _: Query<AuditFilters>) -> Result<Found<AuditEntry>, ActionError> {
        let of = |when, who, action, field, old: Option<&str>, new| AuditEntry {
            when: say(when),
            who: Some(say(who)),
            action: Some(say(action)),
            field: Some(say(field)),
            old_value: old.map(say),
            new_value: Some(say(new)),
        };
        let rows = vec![
            of("2026-11-02T10:30:00", "ada", "update", "price", Some("4.5"), "5.0"),
            of("2026-11-02T10:30:00", "ada", "update", "currency", Some("USD"), "EUR"),
            of("2026-10-01T09:00:00", "bob", "create", "price", None, "4.5"),
        ];
        let count = rows.len();
        Ok(Found::page(rows, count).page_size(count))
    }
}

/// Cell looks, totals, groups and layouts: rows with the names other lists already have.
mod backoffice {
    use super::say;
    use mateu::prelude::*;

    #[model(tone_when("row.amount < 0", "danger"))]
    #[derive(Default)]
    pub struct Shipment {
        r#ref: String,
        #[field(icon_for("AIR", "vaadin:airplane", label = "Air"), icon_for("SEA", "vaadin:boat", tone = "info"))]
        mode: String,
        #[field(tone_when("row.amount < 0", "danger"), tone_when("row.amount > 1000", "success"))]
        amount: f64,
    }

    /// `ShipmentsListing` is another one's name; the underscore keeps the page's title.
    #[allow(non_camel_case_types)]
    #[ui("/conformance/cell-icons-tones", title = "Shipments")]
    #[derive(Default)]
    pub struct Shipments_Listing;
    listing_over!(Shipments_Listing, Shipment, NoFilters, page vec![Shipment { r#ref: say("S-1"), mode: say("AIR"), amount: 1200.0 }]);

    #[model]
    #[derive(Default)]
    pub struct OrderItem {
        #[field(group_by("span", columns = ["orderRef", "customer"]))]
        order_ref: String,
        customer: String,
        item: String,
        qty: i64,
    }

    #[ui("/conformance/group-span", title = "Order items")]
    #[derive(Default)]
    pub struct OrderItemsListing;
    listing_over!(OrderItemsListing, OrderItem, NoFilters, page vec![OrderItem {
        order_ref: say("A-1"),
        customer: say("Ann"),
        item: say("Room"),
        qty: 1,
    }]);

    #[model(summary(by = "currency"))]
    #[derive(Default)]
    pub struct Payment {
        r#ref: String,
        currency: String,
        #[field(money, aggregate = "sum")]
        amount: f64,
        #[field(aggregate = "count")]
        invoice: Option<String>,
    }

    #[ui("/conformance/summary-band", title = "Payments")]
    #[derive(Default)]
    pub struct PaymentsListing;
    listing_over!(PaymentsListing, Payment, NoFilters, page {
        let of = |r#ref, currency, amount, invoice: Option<&str>| Payment { r#ref: say(r#ref), currency: say(currency), amount, invoice: invoice.map(say) };
        vec![of("P-1", "EUR", 10.5, Some("F-1")), of("P-2", "USD", 4.0, None), of("P-3", "EUR", 2.0, Some("F-3"))]
    });

    #[model]
    #[derive(Default)]
    pub struct Member {
        name: String,
        #[field(lookup)]
        team_id: String,
    }

    #[ui("/conformance/lookup-column", title = "Members")]
    #[derive(Default)]
    pub struct MembersListing;
    listing_over!(MembersListing, Member, NoFilters, page {
        let of = |name, team| Member { name: say(name), team_id: say(team) };
        vec![of("Ana", "t-2"), of("Bo", "t-9")]
    });
    impl Page for MembersListing {
        fn lookup_label(&self, _: &str, id: &Value) -> Option<String> {
            (id == "t-2").then(|| say("Billing"))
        }
    }

    #[model]
    #[derive(Default)]
    pub struct TraceSpan {
        span: String,
        timeline: Option<Bar>,
    }

    #[ui("/conformance/bar-cells", title = "Trace")]
    #[derive(Default)]
    pub struct TraceListing;
    listing_over!(TraceListing, TraceSpan, NoFilters, page {
        let of = |span, bar| TraceSpan { span: say(span), timeline: Some(bar) };
        vec![
            of("checkout", Bar::new(0.0, 6300.0, 6300.0)),
            of("charge-payment", Bar::new(2593.0, 3717.0, 6300.0).tone("danger").label("+2593 ms · 3.7 s")),
            of("progress", Bar::percent(40.0)),
        ]
    });

    #[model]
    #[derive(Default)]
    pub struct WideOrder {
        r#ref: String,
        #[field(frozen = "start")]
        customer: String,
        city: String,
        #[field(frozen = "end")]
        total: f64,
        status: String,
    }

    #[ui("/conformance/listing-frozen-columns", title = "Wide orders")]
    #[derive(Default)]
    pub struct WideOrdersListing;
    listing_over!(WideOrdersListing, WideOrder, NoFilters, page vec![WideOrder {
        r#ref: say("O-1"),
        customer: say("Ann"),
        city: say("Lyon"),
        total: 120.0,
        status: say("OPEN"),
    }]);

    #[model]
    #[derive(Default)]
    pub struct Product {
        name: String,
        category: String,
        price: f64,
    }

    #[ui("/conformance/grid-layouts", title = "Products")]
    #[derive(Default)]
    pub struct SwitchableProductsListing;
    listing_over!(SwitchableProductsListing, Product, NoFilters, page {
        let of = |name, category, price| Product { name: say(name), category: say(category), price };
        vec![of("Desk", "Furniture", 199.0), of("Lamp", "Lighting", 39.0)]
    }, {
        fn look(&self) -> ListLook {
            ListLook { grid_layouts: vec![say("table"), say("list"), say("cards")], ..ListLook::default() }
        }
    });

    use serde_json::Value;
}

/// Date matrices: a strip of months, sub-rows with editors, a sheet of rates and a stock with layers.
mod matrices {
    use super::say;
    use mateu::matrix::*;
    use mateu::prelude::*;
    use mateu::{Component, component as c, parts};

    macro_rules! matrix_page {
        ($page:ident, $grid:expr $(, $toolbar:expr)?) => {
            impl Page for $page {
                fn component(&self) -> Option<Component> {
                    let title = <$page as mateu::Model>::describe().title.clone().unwrap_or_default();
                    Some(c::Form::new(title)$(.toolbar($toolbar))?.content(parts![$grid]).into())
                }
                fn component_style(&self) -> Option<String> {
                    None
                }
            }
        };
    }

    fn save_button() -> Vec<Component> {
        parts![c::Button::new("Save", "save")]
    }

    /// Past before 4 May, closed 10–14 May, on request 20 May, an event 1 June.
    fn strip_cell(day: &str) -> MatrixCell {
        const WEEKENDS: [&str; 18] = [
            "05-02", "05-03", "05-09", "05-10", "05-16", "05-17", "05-23", "05-24", "05-30", "05-31", "06-06", "06-07", "06-13", "06-14", "06-20",
            "06-21", "06-27", "06-28",
        ];
        // The strip declares no layers: this value must not travel.
        let mut cell = MatrixCell::of_layers([("cost", &"LEAK")]);
        if day < "2026-05-04" {
            return cell.past(true);
        }
        if ("2026-05-10"..="2026-05-14").contains(&day) {
            cell = cell.tone("danger").tooltip("Closed");
        } else if WEEKENDS.contains(&&day[5..]) {
            cell = cell.tone("neutral");
        }
        match day {
            "2026-05-20" => cell.mark("warning").tooltip("On request"),
            "2026-06-01" => cell.icon("star").tooltip("Trade fair"),
            _ => cell,
        }
    }

    #[ui("/conformance/matrix-selection", title = "Inventory")]
    #[derive(Default)]
    pub struct InventoryStripPage {}
    matrix_page!(InventoryStripPage, {
        let season = |label, season| {
            let parameters = [(say("season"), Value::from(season))].into_iter().collect::<std::collections::BTreeMap<_, _>>();
            MatrixSelectionAction::of("moveToSeason", label).parameters(parameters).group("Season")
        };
        let asks = MatrixConfirmation::new().message("Close sales on {count} days?").confirmation_text("Stop sell");
        MatrixGrid::month_day_strip("inventory", (2026, 5)..=(2026, 6), strip_cell)
            .row_header_label("Month")
            .legend(vec![
                MatrixLegendItem::fill("Closed", "danger"),
                MatrixLegendItem::fill("Weekend", "neutral"),
                MatrixLegendItem::mark("On request", "warning"),
            ])
            .selection_actions(vec![
                MatrixSelectionAction::of("stopSell", "Stop sell").icon("lock").confirmation(asks),
                MatrixSelectionAction::of("openSell", "Open sell"),
                season("High season", "high"),
                season("Low season", "low"),
            ])
    });

    #[actions]
    impl InventoryStripPage {
        #[action]
        fn stop_sell(&self, matrix: MatrixChanges) -> Message {
            let days = matrix.selected_days("inventory");
            let (Some(first), Some(last)) = (days.first(), days.last()) else { return Message::new("Nothing selected") };
            Message::new(format!("Stop sell: {} days, {first} to {last}", days.len()))
        }
        #[action]
        fn open_sell(&self, matrix: MatrixChanges) -> Message {
            Message::new(format!("Open sell: {}", matrix.selection("inventory").len()))
        }
        #[action]
        fn move_to_season(&self, matrix: MatrixChanges) -> Message {
            let season = matrix.parameter("season").unwrap_or_default();
            Message::new(format!("Season {season}: {} days", matrix.selected_days("inventory").len()))
        }
    }

    fn texts(edits: Vec<MatrixEdit>) -> String {
        edits.iter().map(|e| format!("{}@{}={}", e.row, e.column, e.value)).collect::<Vec<_>>().join(", ")
    }

    #[ui("/conformance/matrix-editor", title = "Allotment")]
    #[derive(Default)]
    pub struct AllotmentPage {}
    matrix_page!(
        AllotmentPage,
        {
            let day = |id, label| MatrixColumn::of(id, label).group("May 2026");
            let of = |value: i32| MatrixCell::of(value);
            let room = MatrixRow::of("dbl", "Double room", [10, 10, 8, 8].map(of)).emphasis(true).children(vec![
                MatrixRow::of("dbl-allot", "Allotment", [of(10), of(10), of(8).mark("info").tooltip("Changed by the hotel on 2 May"), of(8)])
                    .editable(true)
                    .editor(MatrixEditor::integer(0, None)),
                MatrixRow::of("dbl-release", "Release (days)", [7, 7, 7, 3].map(of)).editable(true).editor(MatrixEditor::integer(0, 30)),
                MatrixRow::of("dbl-free", "Free", [of(2), of(0), of(-1).tone("danger").tooltip("One room overbooked"), of(3)]),
            ]);
            MatrixGrid::new("allotment")
                .row_header_label("Room type")
                .edit_mode("batch")
                .selection("range")
                .selection_actions(vec![MatrixSelectionAction::of("closeSales", "Close sales")])
                .tone_rules(vec![MatrixToneRule::of("value < 0", "danger"), MatrixToneRule::of("value === 0", "warning")])
                .legend(vec![MatrixLegendItem::fill("Overbooked", "danger"), MatrixLegendItem::mark("Changed by the hotel", "info")])
                .columns(vec![
                    day("2026-05-11", "Mon 11").past(true),
                    day("2026-05-12", "Tue 12"),
                    day("2026-05-13", "Wed 13"),
                    day("2026-05-14", "Thu 14"),
                ])
                .sections(vec![MatrixSection::new().id("rooms").title("Rooms").header("Contract 2026 · net rates").rows(vec![room])])
        },
        save_button()
    );

    #[actions]
    impl AllotmentPage {
        #[action]
        fn save(&self, matrix: MatrixChanges) -> Message {
            let edits = matrix.edits("allotment");
            Message::new(format!("Saved {}: {}", edits.len(), texts(edits)))
        }
        #[action]
        fn close_sales(&self, matrix: MatrixChanges) -> Message {
            Message::new(format!("Closed {}", matrix.selection("allotment").len()))
        }
    }

    #[ui("/conformance/matrix-spreadsheet", title = "Rates")]
    #[derive(Default)]
    pub struct RatesSheetPage {}
    matrix_page!(
        RatesSheetPage,
        {
            let rate = |id, label, code, board, bar| {
                let attributes = [(say("code"), say(code)), (say("board"), say(board))].into_iter().collect::<std::collections::BTreeMap<_, _>>();
                MatrixRow::of(id, label, [MatrixCell::of(bar), MatrixCell::of("")]).editable(true).attributes(attributes)
            };
            MatrixGrid::new("rates")
                .row_header_label("Room")
                .edit_mode("batch")
                .selection("range")
                .row_filter(true)
                .add_column_action_id("addRatePlan")
                .add_column_label("Add rate plan")
                .attribute_columns(vec![MatrixColumn::of("code", "Code"), MatrixColumn::of("board", "Board")])
                .columns(vec![
                    MatrixColumn::of("bar", "BAR").editor(MatrixEditor::number().min(0.0).step(0.5)),
                    MatrixColumn::of("note", "Note").editor(MatrixEditor::text()),
                ])
                .sections(vec![MatrixSection::new().rows(vec![
                    rate("dbl-bb", "Double", "DBL", "BB", "120.00"),
                    rate("dbl-hb", "Double", "DBL", "HB", "150.00"),
                    rate("sgl-bb", "Single", "SGL", "BB", "90.00"),
                ])])
        },
        save_button()
    );

    #[actions]
    impl RatesSheetPage {
        #[action]
        fn save(&self, matrix: MatrixChanges) -> Message {
            Message::new(format!("Saved {}", matrix.edits("rates").len()))
        }
        #[action]
        fn add_rate_plan(&self) -> Message {
            Message::new("Add rate plan")
        }
    }

    #[ui("/conformance/matrix-layers", title = "Stock")]
    #[derive(Default)]
    pub struct StockLayersPage {}
    matrix_page!(
        StockLayersPage,
        {
            // No layer declares the cost: it must not travel.
            let stock = |allotment: i32, sold: i32, rate: &str| {
                MatrixCell::of_layers([
                    ("allotment", &allotment),
                    ("sold", &sold),
                    ("available", &(allotment - sold)),
                    ("rate", &rate),
                    ("cost", &"LEAK"),
                ])
            };
            let day = |id, label| MatrixColumn::of(id, label).group("May 2026");
            // The plain value is the first layer's.
            let plain = MatrixCell::of_layers([("sold", &"2"), ("available", &"2"), ("rate", &"80.00")]).value("4");
            MatrixGrid::new("stock")
                .row_header_label("Room type")
                .edit_mode("batch")
                .layers(vec![
                    MatrixLayer::of("allotment", "Allotment").editable(true).editor(MatrixEditor::integer(0, None)),
                    MatrixLayer::of("sold", "Sold"),
                    MatrixLayer::of("available", "Available").hidden(true),
                    MatrixLayer::of("rate", "Rate").editable(true).hidden(true).editor(MatrixEditor::number().min(0.0)),
                ])
                .window_action_id("moveWindow")
                .window_start("2026-05-11")
                .window_label("11–13 May 2026")
                .columns(vec![day("2026-05-11", "Mon 11"), day("2026-05-12", "Tue 12"), day("2026-05-13", "Wed 13")])
                .sections(vec![MatrixSection::new().rows(vec![
                    MatrixRow::of("dbl", "Double room", [stock(10, 6, "120.00"), stock(10, 8, "120.00"), stock(8, 8, "135.00")]).editable(true),
                    MatrixRow::of("sgl", "Single room", [plain, stock(4, 1, "80.00"), stock(4, 0, "80.00")]).editable(true),
                ])])
        },
        save_button()
    );

    #[actions]
    impl StockLayersPage {
        #[action]
        fn save(&self, matrix: MatrixChanges) -> Message {
            let edits = |layer| texts(matrix.layer_edits("stock", layer));
            Message::new(format!("Saved allotment: {}; rate: {}", edits("allotment"), edits("rate")))
        }
        #[action]
        fn move_window(&self, matrix: MatrixChanges) -> Message {
            Message::new(format!("Window {} from {}", matrix.window_step(), matrix.window_start().unwrap_or(say("null"))))
        }
    }

    use serde_json::Value;
}

cases! {
    "record-page-banner-buttons" => OverdueStays,
    "split-listing" => SplitBooks,
    "crud" => ProductsCrud,
    "crud-new" => ProductsCrud,
    "crud-view" => ProductsCrud,
    "crud-edit" => ProductsCrud,
    "crud-search" => ProductsCrud,
    "record-edit-in-place" => InPlaceProductsCrud,
    "view-toolbar-button" => ProductsWithViewButton,
    "bulk-actions" => BulkProductsCrud,
    "listing-filters" => FilteredBooks,
    "hero-search-filters" => HeroBooks,
    "bulk-actions-listing" => BulkBooks,
    "bulk-bar-listing" => BulkBarBooks,
    "bulk-actions-unlabeled" => UnlabeledBulkBooks,
    "listing-navigable" => NavigableBooks,
    "listing-navigable-header" => NavigableBooksWithHeader,
    "listing-own-actions" => OwnActionBooks,
    "listing-columns" => MeasurementsListing,
    "crud-grouped" => SalesCrud,
    "crud-hidden-in" => EmployeesCrud,
    "crud-hidden-in-edit" => EmployeesCrud,
    "crud-hidden-in-new" => EmployeesCrud,
    "crud-hidden-constraints-edit" => SeatsCrud,
    "crud-hidden-constraints-new" => SeatsCrud,
    "crud-nested-form" => PurchaseOrdersCrud,
    "crud-nested-form-action" => PurchaseOrder,
    "crud-generated-new" => CasesCrud,
    "crud-generated-edit" => CasesCrud,
    "listing-column-options" => ShipmentsListing,
    "listing-mapped-values" => TicketsListing,
    "audit-history" => AuditedPrices,
    "audit-history-dialog" => AuditedPrices,
    "audit-history-search" => AuditedPrices,
    "cell-icons-tones" => Shipments_Listing,
    "group-span" => OrderItemsListing,
    "summary-band" => PaymentsListing,
    "lookup-column" => MembersListing,
    "lookup-column-search" => MembersListing,
    "bar-cells" => TraceListing,
    "bar-cells-search" => TraceListing,
    "listing-frozen-columns" => WideOrdersListing,
    "grid-layouts" => SwitchableProductsListing,
    "matrix-selection" => InventoryStripPage,
    "matrix-selection-action" => InventoryStripPage,
    "matrix-selection-action-parameters" => InventoryStripPage,
    "matrix-editor" => AllotmentPage,
    "matrix-editor-save" => AllotmentPage,
    "matrix-spreadsheet" => RatesSheetPage,
    "matrix-layers" => StockLayersPage,
    "matrix-layers-save" => StockLayersPage,
    "matrix-layers-window" => StockLayersPage,
}
