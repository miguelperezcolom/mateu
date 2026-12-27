//! Lists: CRUDs, listings, matrices, subresources and routed tabs.

use backoffice::*;
use mateu::prelude::*;

/// Not answered yet. A case is only ever taken out of here: one that passes and is still listed fails the run.
pub const KNOWN_GAPS: &[&str] = &["matrix-editor", "matrix-editor-save", "matrix-layers", "matrix-layers-save", "matrix-layers-window", "matrix-selection", "matrix-selection-action", "matrix-selection-action-parameters", "matrix-spreadsheet", "page-back-link-chain", "page-back-link-chain-nested", "page-back-link-code-shell", "routed-tabs-crud-listing", "routed-tabs-crud-new", "routed-tabs-crud-search", "routed-tabs-deep-link", "routed-tabs-default-child", "routed-tabs-hidden-tab", "routed-tabs-key-in-url", "routed-tabs-keys", "routed-tabs-master", "routed-tabs-master-on-tab", "routed-tabs-segment-tab", "routed-tabs-tab", "subresource-inline-trap", "subresource-listing", "subresource-only", "subresource-page", "subresource-search"];

/// The request, with a real seal of this server where the corpus has `<seal>`.
pub fn sealed(_mateu: &mateu::Mateu, request: serde_json::Value) -> serde_json::Value {
    request
}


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

#[model]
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

cases! {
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
}
