//! Forms inside forms, and lists of rows.

use mateu::prelude::*;

#[model]
#[derive(Clone)]
struct GuestRow {
    name: String,
    age: i64,
}
fresh!(GuestRow { name = "", age = 0 });

#[ui("/conformance/grid-field", title = "Guest grid")]
struct GridField {
    #[field(on_row_selected = "on_sel")]
    guests: Vec<GuestRow>,
}
fresh!(GridField { guests = [GuestRow { name: "Alice".into(), age: 34 }, GuestRow { name: "Bob".into(), age: 29 }] });

#[actions]
impl GridField {
    #[handler]
    fn on_sel(&self) {}
}

#[model]
#[derive(Default)]
struct LineRow {
    product: String,
    #[field(details)]
    notes: String,
}

#[ui("/conformance/grid-field-detail", title = "Order lines")]
struct GridFieldDetail {
    #[field(detail_form("bottom", columns = 1, style = "padding: 1rem;", theme = "compact", min_height_when_detail_visible = "20rem"))]
    lines: Vec<LineRow>,
}
fresh!(GridFieldDetail { lines = [LineRow { product: "Desk".into(), notes: "Oak".into() }] });

#[derive(Choices, Clone, Debug)]
enum InvoiceLineKind {
    Room,
    #[allow(dead_code)]
    Minibar,
}

#[model]
struct InvoiceLineRow {
    #[field(hidden)]
    id: String,
    #[field(required)]
    concept: String,
    kind: InvoiceLineKind,
    #[field(min = 1)]
    quantity: i64,
    invoiced: bool,
    #[field(read_only)]
    total: String,
}
fresh!(InvoiceLineRow { id = "l1", concept = "Double room", kind = InvoiceLineKind::Room, quantity = 2, invoiced = true, total = "240" });

#[model]
struct InvoicePartyRow {
    #[field(required)]
    name: String,
    tax_id: String,
    street: String,
    city: String,
    postcode: String,
    country: String,
}
fresh!(InvoicePartyRow { name = "Ada", tax_id = "X1", street = "Mayor 1", city = "Palma", postcode = "07001", country = "ES" });

#[ui("/conformance/grid-field-in-place", title = "Invoice lines")]
struct GridFieldInPlace {
    lines: Vec<InvoiceLineRow>,
    parties: Vec<InvoicePartyRow>,
}
fresh!(GridFieldInPlace { lines = [InvoiceLineRow::default()], parties = [InvoicePartyRow::default()] });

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
    #[shortcut = "ctrl+alt+v"]
    fn verify(&self) -> Message {
        Message::success(format!("Verified {}", self.name))
    }
    #[button]
    fn contact(&self) -> Message {
        Message::success(format!("Contacting {}", self.email))
    }
}

#[model]
struct DeliveryInfo {
    city: String,
    days: i64,
}
fresh!(DeliveryInfo { city = "Palma", days = 3 });

#[ui("/conformance/inline-form", title = "Inline form")]
struct InlineForm {
    #[field(section = "Order")]
    reference: String,
    #[field(section = "Supplier", inline)]
    supplier: SupplierInfo,
    #[field(section = "Delivery")]
    delivery: DeliveryInfo,
}
fresh!(InlineForm { reference = "PO-1", supplier = SupplierInfo::default(), delivery = DeliveryInfo::default() });

#[model]
struct ContactInfo {
    #[field(hidden = "state.reference == 'internal'")]
    phone: String,
    #[field(disabled)]
    email: String,
}
fresh!(ContactInfo { phone = "600 000 000", email = "buyer@acme.test" });

#[ui("/conformance/inline-form-rules", title = "Inline form rules")]
struct InlineFormRules {
    #[field(disabled)]
    reference: String,
    #[field(inline)]
    contact: ContactInfo,
}
fresh!(InlineFormRules { reference = "PO-1", contact = ContactInfo::default() });

#[model]
struct NtRate {
    code: String,
    price: i64,
}
fresh!(NtRate { code = "", price = 0 });

/// Two tabs deep: a field, a list and its own actions.
#[model]
struct NtPrices {
    season: String,
    rates: Vec<NtRate>,
}
fresh!(NtPrices { season = "High", rates = [NtRate { code: "BAR".into(), price: 120 }] });

#[actions]
impl NtPrices {
    #[toolbar]
    fn apply_rate(&self, call: &Call) -> Message {
        let picked: Vec<_> = call.selected_in::<NtRate>("rates").into_iter().map(|r| r.code).collect();
        Message::new(format!("Applied [{}] in {}", picked.join(", "), self.season))
    }
}

#[model]
struct NtConditions {
    #[field(tab("Prices", key = "prices"))]
    prices: NtPrices,
    #[field(tab("Offers", key = "offers"))]
    offers: String,
}
fresh!(NtConditions { prices = NtPrices::default(), offers = "none" });

#[ui("/conformance/nested/hotel/:id", title = "Hotel")]
struct NtHotel {
    id: Option<String>,
    #[field(tab("General", key = "general"))]
    name: String,
    #[field(tab("Conditions", key = "conditions"))]
    conditions: NtConditions,
}
fresh!(NtHotel { id = None::<String>, name = "Hotel 42", conditions = NtConditions::default() });

#[model]
#[derive(Clone)]
struct W1RoomRates {
    double_room: i64,
    single_room: i64,
}
fresh!(W1RoomRates { double_room = 120, single_room = 90 });

#[model]
struct W1Prices {
    season: String,
    room_rates: W1RoomRates,
}
fresh!(W1Prices { season = "High", room_rates = W1RoomRates::default() });

#[actions]
impl W1Prices {
    #[toolbar]
    fn edit_rates(&self) -> Dialog {
        Dialog::new("Edit rates", Component::view(self.room_rates.clone())).bind("roomRates").close_button_on_header(false)
    }
}

#[model]
struct W1Allotment {
    released: i64,
}
fresh!(W1Allotment { released = 0 });

/// One tab opens a dialog over a part of the page, the other loads when it is opened.
#[ui("/conformance/w1/hotel/:id", title = "Hotel")]
struct W1Hotel {
    id: Option<String>,
    #[field(tab("Prices", key = "prices"))]
    prices: W1Prices,
    #[field(tab("Allotment", key = "allotment", load = "ON_OPEN"))]
    allotment: W1Allotment,
}
fresh!(W1Hotel { id = None::<String>, prices = W1Prices::default(), allotment = W1Allotment::default() });

/// Lookups in nested forms: the page declares the search of each under its whole id.
#[model]
struct StockAddress {
    street: String,
    #[field(lookup)]
    town: String,
}

impl Default for StockAddress {
    fn default() -> Self {
        Self { street: "Main st".into(), town: "PMI".into() }
    }
}

#[model]
struct StockSupplier {
    name: String,
    #[field(lookup)]
    city: String,
    address: StockAddress,
}

impl Default for StockSupplier {
    fn default() -> Self {
        Self { name: "Acme".into(), city: "PMI".into(), address: StockAddress::default() }
    }
}

#[ui("/conformance/nested-lookup", title = "Nested lookup")]
struct NestedLookupForm {
    reference: String,
    supplier: StockSupplier,
}

impl Default for NestedLookupForm {
    fn default() -> Self {
        Self { reference: "ST-1".into(), supplier: StockSupplier::default() }
    }
}

cases! {
    "grid-field" => GridField,
    "grid-field-detail" => GridFieldDetail,
    "grid-field-in-place" => GridFieldInPlace,
    "inline-form" => InlineForm,
    "inline-form-action" => InlineForm,
    "inline-form-rules" => InlineFormRules,
    "nested-lookup" => NestedLookupForm,
    "nested-tab-keys" => NtHotel,
    "nested-form-action-deep" => NtHotel,
    "lazy-tab" => W1Hotel,
    "bound-dialog" => W1Hotel,
}
