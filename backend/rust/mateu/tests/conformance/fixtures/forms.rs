//! Fields, their kinds and looks, and how a form lays them out.

use mateu::prelude::*;
use std::collections::BTreeMap;

#[derive(Choices, Clone, Debug)]
enum Colour {
    #[choice("red")]
    Red,
    #[choice("green")]
    Green,
    #[choice("blue")]
    Blue,
}

#[ui("/conformance/simple-form", title = "Simple form", subtitle = "Every basic field kind")]
struct SimpleForm {
    #[field(section = "Identity")]
    name: String,
    age: i64,
    active: bool,
    #[field(date)]
    birth_date: String,
    colour: Colour,
}
fresh!(SimpleForm { name = "Ada", age = 36, active = true, birth_date = "1815-12-10", colour = Colour::Green });

#[ui("/conformance/form-columns", title = "Form columns")]
struct FormColumnsForm {
    first_name: String,
    last_name: String,
    email: String,
    phone: String,
    city: String,
    country: String,
    notes: String,
}
fresh!(FormColumnsForm {
    first_name = "Ada",
    last_name = "Lovelace",
    email = "ada@example.com",
    phone = "555-0100",
    city = "London",
    country = "UK",
    notes = "Analyst",
});

#[ui("/conformance/tabs", title = "Tabs")]
struct Tabs {
    #[field(tab = "General")]
    name: String,
    #[field(tab = "General")]
    email: String,
    #[field(tab = "Details")]
    role: String,
    #[field(tab = "Details")]
    city: String,
}
fresh!(Tabs { name = "Ada", email = "ada@example.com", role = "Analyst", city = "London" });

#[ui("/conformance/zones", title = "Zoned form", zones(("left", "64%"), ("right", "36%")))]
struct ZonedForm {
    #[field(section("Main", zone = "left"))]
    name: String,
    #[field(section("Side", zone = "right"))]
    notes: String,
}
fresh!(ZonedForm { name = "Ada", notes = "Quiet" });

#[ui("/conformance/zones-band", title = "Zoned form with bands", zones(("left", "62%"), ("right", "")))]
struct ZonedBandForm {
    #[field(section = "Contact")]
    name: String,
    #[field(section("Account", zone = "left"))]
    account: String,
    #[field(section("Customer", zone = "right"))]
    customer: String,
    #[field(section = "Notes")]
    notes: String,
}
fresh!(ZonedBandForm { name = "Ada", account = "ACC-1", customer = "Lovelace", notes = "Quiet" });

#[ui("/conformance/money-field", title = "Money field")]
struct MoneyField {
    #[field(money)]
    price: f64,
    #[field(money, plain_text)]
    total: f64,
}
fresh!(MoneyField { price = 1250.5, total = 99.5 });

#[ui("/conformance/separator-text", title = "Guest file")]
struct SeparatorText {
    #[field(section("Documento", property_list = true))]
    documento: String,
    nombre: String,
    #[field(section = "Contacto")]
    telefono: String,
    #[field(separator_before)]
    email: String,
    #[field(text_field(size = "xl"))]
    titular: String,
}
fresh!(SeparatorText {
    documento = "12345678X",
    nombre = "María",
    telefono = "+34 600 000 000",
    email = "maria@example.com",
    titular = "Bienvenida",
});

#[ui("/conformance/client-rules", title = "Client rules")]
struct ClientRules {
    #[field(disabled)]
    code: String,
    special: bool,
    #[field(hidden = "!state.special")]
    nickname: String,
}
fresh!(ClientRules { code = "X-1", special = false, nickname = "" });

#[derive(Choices, Clone, Debug)]
enum Size {
    Small,
    Medium,
    Large,
}

#[ui("/conformance/small-enum-radio", title = "Small enum radio", auto_layout)]
struct SmallEnumRadio {
    size: Size,
}
fresh!(SmallEnumRadio { size = Size::Medium });

#[ui("/conformance/validation", title = "Validated form")]
struct ValidatedForm {
    #[field(required)]
    name: String,
    #[field(required)]
    email: String,
    #[field(min = 18, max = 99)]
    age: i64,
}
fresh!(ValidatedForm { name = "Ada", email = "ada@example.com", age = 36 });

#[ui("/conformance/validation-text", title = "Validated text")]
struct ValidatedTextForm {
    #[field(required, length(3, 8), pattern = "^[A-Z]+$")]
    code: String,
    #[field(length(min = 2))]
    nickname: String,
    #[field(length(max = 140))]
    bio: String,
    #[field(length(max = 10, message = "Too long"))]
    tag: String,
    #[field(pattern("^[0-9]{5}$", "Five digits"), hidden = "state['code'] === ''")]
    zip: String,
}
fresh!(ValidatedTextForm { code = "ABC", nickname = "", bio = "", tag = "", zip = "" });

#[ui("/conformance/validation-locked", title = "Locked fields")]
struct LockedFieldsForm {
    #[field(required)]
    name: String,
    #[field(required, read_only)]
    code: String,
    #[field(length(min = 3), plain_text)]
    caption: String,
}
fresh!(LockedFieldsForm { name = "Ada", code = "A-1", caption = "Hello" });

#[ui("/conformance/validation-unless", title = "Locked by permission")]
struct LockedByPermissionForm {
    #[field(required)]
    name: String,
    #[field(required, read_only_unless(roles = ["manager"]))]
    notes: String,
}
fresh!(LockedByPermissionForm { name = "Ada", notes = "n/a" });

#[ui("/conformance/validation-read-only-view", title = "Read-only view", read_only)]
struct ReadOnlyValidatedView {
    #[field(required)]
    name: String,
    #[field(length(min = 3))]
    code: String,
}
fresh!(ReadOnlyValidatedView { name = "Ada", code = "ABC" });

#[ui("/conformance/stereotypes", title = "Stereotypes")]
struct Stereotypes {
    #[field(stereotype = "slider")]
    volume: i64,
    #[field(stereotype = "stars")]
    rating: i64,
    #[field(password)]
    secret: String,
    #[field(stereotype = "textarea")]
    notes: String,
}
fresh!(Stereotypes { volume = 50, rating = 4, secret = "hunter2", notes = "Some longer text" });

#[ui("/conformance/multiline-field", title = "Multiline field")]
struct MultilineFieldForm {
    name: String,
    #[field(multiline)]
    notes: String,
}
fresh!(MultilineFieldForm { name = "Ada", notes = "line 1\nline 2" });

#[ui("/conformance/tree-select", title = "Tree select")]
#[derive(Default)]
struct TreeSelectForm {
    #[field(tree_select(leaves_only = true))]
    zone: String,
}

fn option(value: &str, label: &str) -> wire::OptionDto {
    wire::OptionDto::new().value(value).label(label)
}

impl Page for TreeSelectForm {
    fn options(&self, _: &str) -> Vec<wire::OptionDto> {
        vec![option("es", "Spain").children(vec![option("mca", "Mallorca"), option("men", "Menorca")]), option("pt", "Portugal")]
    }
}

#[ui("/conformance/field-help", title = "Field help")]
struct FieldHelpForm {
    #[field(help = "We never share it")]
    email: String,
    #[field(slider_min = 10, slider_max = 50)]
    volume: i64,
}
fresh!(FieldHelpForm { email = "", volume = 20 });

#[ui("/conformance/bulleted-list", title = "Bulleted list")]
struct BulletedListPage {
    #[field(bulleted_list)]
    preferences: Vec<String>,
}
fresh!(BulletedListPage { preferences = ["Extra pillow", "High floor", "Sea view"].map(String::from) });

#[ui("/conformance/toc", title = "Long document", toc)]
struct TocPage {
    #[field(section = "Overview")]
    summary: String,
    #[field(section = "Details")]
    detail: String,
    #[field(section = "Contact")]
    phone: String,
    #[field(section = "History")]
    history: String,
    #[field(section = "Notes")]
    notes: String,
}
fresh!(TocPage { summary = "All good", detail = "Everything", phone = "+34 600 000 000", history = "Created 2026", notes = "None" });

#[ui("/conformance/section-options", title = "Section options")]
#[derive(Default)]
struct SectionOptionsForm {
    #[field(section("Guests", sticky = true))]
    lead: Option<String>,
    second: Option<String>,
    third: Option<String>,
    fourth: Option<String>,
    #[field(section("Notes", columns = 1, style = "gap: 0;"))]
    first: Option<String>,
    other: Option<String>,
    more: Option<String>,
    last: Option<String>,
}

#[ui("/conformance/tabs-in-sections", title = "Tabs in sections")]
struct TabsInSections {
    #[field(section = "Customer")]
    name: String,
    #[field(section = "Customer")]
    email: String,
    #[field(section = "Address", tab = "Home")]
    street: String,
    #[field(section = "Address", tab = "Work")]
    office: String,
}
fresh!(TabsInSections { name = "Ada", email = "ada@example.com", street = "Baker Street", office = "Bletchley Park" });

#[ui("/conformance/tab-shortcuts", title = "Tabs")]
struct TabShortcuts {
    #[field(tab("General", shortcut = "alt+1"))]
    name: String,
    #[field(tab("Details", shortcut = "alt+2"))]
    city: String,
}
fresh!(TabShortcuts { name = "Ada", city = "London" });

#[derive(Choices, Clone, Debug)]
enum FieldSize {
    S,
    M,
    L,
}

#[ui("/conformance/field-decorations", title = "Decorations", style = "max-width: 40rem;", css_classes = "decorated")]
struct FieldDecorations {
    #[field(use_radio_buttons, options_layout = 3)]
    size: FieldSize,
    #[field(field_style = "color: grey;")]
    styled: String,
    #[field(div_style = "padding: 1rem;")]
    wrapped: String,
    #[field(notice("warning", slim = true, action_label = "Review", action_id = "review"))]
    complaints: String,
}
fresh!(FieldDecorations { size = FieldSize::M, styled = "a", wrapped = "c", complaints = "2 complaints pending" });

#[ui(
    "/conformance/class-rules",
    title = "Order",
    rule("state.total > 100", "SetDataValue", field_name = "discount", field_attribute = "hidden", expression = "false"),
    validation("state.total >= 0", "total", "Cannot be negative")
)]
struct ClassRulesForm {
    total: i64,
    discount: String,
}
fresh!(ClassRulesForm { total = 10, discount = "" });

#[ui("/conformance/lookup", title = "Lookup")]
struct LookupForm {
    #[field(lookup)]
    supplier: String,
}
fresh!(LookupForm { supplier = "a2" });

impl Page for LookupForm {
    fn lookup_label(&self, _: &str, value: &serde_json::Value) -> Option<String> {
        (value == "a2").then(|| "Acme".into())
    }
}

#[ui("/conformance/rest-source", title = "Shipping")]
#[derive(Default)]
struct RestSourceForm {
    #[field(rest_options(url = "https://api.example.com/countries?q=${state.country}", items_path = "items", value_path = "code", label_path = "name"))]
    country: Option<String>,
    #[field(rest_options = "currencies")]
    currency: Option<String>,
}

#[ui("/conformance/multilingual-field", title = "Multilingual field")]
struct MultilingualFieldForm {
    #[field(multilingual(["es", "en", "de"], multiline = true), required)]
    description: BTreeMap<String, String>,
    #[field(multilingual(["en", "fr"], translatable = false, auto_translate = true))]
    slogan: BTreeMap<String, String>,
}
fresh!(MultilingualFieldForm { description = [("es".to_string(), "Mesa".to_string())], slogan = [] });

#[ui("/conformance/field-suppliers", title = "Field suppliers")]
struct FieldSuppliersForm {
    name: String,
    notes: String,
    code: String,
    secret: String,
    email: String,
    phone: String,
    city: String,
}
fresh!(FieldSuppliersForm {
    name = "Ada",
    notes = "Quiet room",
    code = "X1",
    secret = "s",
    email = "ada@example.com",
    phone = "555",
    city = "Palma",
});

impl Page for FieldSuppliersForm {
    fn label_of(&self, field: &str) -> Option<String> {
        (field == "name").then(|| "Guest name".into())
    }
    fn description_of(&self, field: &str) -> Option<String> {
        (field == "notes").then(|| "Shown to housekeeping".into())
    }
    fn style_of(&self, field: &str) -> Option<String> {
        (field == "code").then(|| "color: red;".into())
    }
    fn stereotype_of(&self, field: &str) -> Option<String> {
        (field == "notes").then(|| "textarea".into())
    }
    fn colspan_of(&self, field: &str) -> Option<i64> {
        (field == "city").then_some(2)
    }
    fn is_disabled(&self, member: &str) -> bool {
        member == "phone"
    }
    fn is_required(&self, field: &str) -> bool {
        field == "email"
    }
    fn is_read_only(&self, field: &str) -> bool {
        field == "code"
    }
    fn is_hidden(&self, member: &str) -> bool {
        member == "secret"
    }
}

#[derive(Choices, Clone, Debug)]
enum ShipmentState {
    Open,
    Shipped,
    #[allow(dead_code)]
    Lost,
}

#[ui("/conformance/status-field", title = "Shipment")]
struct ShipmentStatusForm {
    #[field(label = "Ref")]
    r#ref: String,
    #[field(read_only, status([("SHIPPED", "SUCCESS"), ("LOST", "DANGER")], "WARNING"))]
    state: ShipmentState,
    #[field(status([("SHIPPED", "SUCCESS"), ("LOST", "DANGER")], "WARNING"))]
    next: ShipmentState,
}
fresh!(ShipmentStatusForm { r#ref = "S-1", state = ShipmentState::Shipped, next = ShipmentState::Open });

#[ui("/conformance/allow-custom-value", title = "Mail")]
struct Mail {
    #[field(stereotype = "combobox", allow_custom_value)]
    subject: String,
    #[field(stereotype = "combobox")]
    closed: String,
}
fresh!(Mail { subject = "Hello", closed = "Hello" });

#[model]
#[derive(Default, Clone)]
struct Lodger {
    name: String,
}

#[ui("/conformance/fixed-rows-field", title = "Stay")]
struct FixedRows {
    #[field(not_creatable, not_deletable)]
    guests: Vec<Lodger>,
    visitors: Vec<Lodger>,
}
fresh!(FixedRows { guests = [Lodger { name: "Ann".into() }], visitors = [Lodger { name: "Bob".into() }] });

cases! {
    "allow-custom-value" => Mail,
    "fixed-rows-field" => FixedRows,
    "simple-form" => SimpleForm,
    "form-columns" => FormColumnsForm,
    "tabs" => Tabs,
    "zones" => ZonedForm,
    "zones-band" => ZonedBandForm,
    "money-field" => MoneyField,
    "separator-text" => SeparatorText,
    "client-rules" => ClientRules,
    "small-enum-radio" => SmallEnumRadio,
    "validation" => ValidatedForm,
    "validation-text" => ValidatedTextForm,
    "validation-locked" => LockedFieldsForm,
    "validation-unless" => LockedByPermissionForm,
    "validation-read-only-view" => ReadOnlyValidatedView,
    "stereotypes" => Stereotypes,
    "multiline-field" => MultilineFieldForm,
    "tree-select" => TreeSelectForm,
    "field-help" => FieldHelpForm,
    "bulleted-list" => BulletedListPage,
    "toc" => TocPage,
    "section-options" => SectionOptionsForm,
    "tabs-in-sections" => TabsInSections,
    "tab-shortcuts" => TabShortcuts,
    "field-decorations" => FieldDecorations,
    "class-rules" => ClassRulesForm,
    "lookup" => LookupForm,
    "rest-source" => RestSourceForm,
    "multilingual-field" => MultilingualFieldForm,
    "field-suppliers" => FieldSuppliersForm,
    "status-field" => ShipmentStatusForm,
}
