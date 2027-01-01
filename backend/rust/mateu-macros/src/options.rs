//! The options of `#[ui]`, `#[field]` and the method attributes: one table, one parser.

use proc_macro2::{Span, TokenStream};
use quote::{ToTokens, quote, quote_spanned};
use syn::parse::{Parse, ParseStream};
use syn::punctuated::Punctuated;
use syn::spanned::Spanned;
use syn::{Expr, ExprLit, ExprUnary, Ident, Lit, Token, UnOp};

/// How an option is written, and what it becomes in the metadata struct.
#[derive(Clone, Copy)]
pub enum Shape {
    /// `required` — a bool; `toc = false` too.
    Flag,
    /// `label = "…"` or `label("…")`; bare, the member's default value.
    Value,
    /// `section("Caption", zone = "left")`: a struct, with these members in positional order.
    Struct(&'static str, &'static [&'static str]),
    /// The same, repeatable.
    Many(&'static str, &'static [&'static str]),
    /// `zones(("left", "64%"), …)`.
    Pairs,
    /// `date`: the field's kind, when its type does not say it.
    Kind(&'static str),
}
use Shape::*;

pub type Table = &'static [(&'static str, Shape)];

const GATE: &[&str] = &["roles"];

pub const PAGE: Table = &[
    ("title", Value),
    ("page_title", Value),
    ("subtitle", Value),
    ("overline", Value),
    ("title_placeholder", Value),
    ("logo", Value),
    ("favicon", Value),
    ("style", Value),
    ("css_classes", Value),
    ("page_width", Value),
    ("page_template", Value),
    ("level", Value),
    ("emits", Value),
    ("page_size", Value),
    ("compact", Flag),
    ("toc", Flag),
    ("static_view", Flag),
    ("auto_layout", Flag),
    ("folded_layout", Flag),
    ("confirm_on_navigation_if_dirty", Flag),
    ("no_breadcrumbs", Flag),
    ("drawer_closed", Flag),
    ("edit_in_drawer", Flag),
    ("split_crud", Flag),
    ("drag_rows", Value),
    ("rest_listing", Struct("RestListing", &["source"])),
    ("rest_data", Struct("RestData", &["source"])),
    ("read_only", Flag),
    ("plain_text", Flag),
    ("app", Struct("App", &["title"])),
    ("auto_save", Struct("AutoSave", &["action"])),
    ("form_layout", Struct("FormLayout", &["columns"])),
    ("foldout_detail", Struct("FoldoutDetail", &["overview"])),
    ("record_page", Struct("RecordPage", &[])),
    ("welcome_banner", Struct("WelcomeBanner", &["title"])),
    ("wizard", Struct("WizardLook", &["layout"])),
    ("zones", Pairs),
    ("breadcrumbs", Pairs),
    ("trigger", Many("Trigger", &["on", "action"])),
    ("subscribe_to", Many("Subscription", &["event", "action"])),
    ("rule", Many("Rule", &["filter", "action"])),
    ("validation", Many("Validation", &["condition", "field_id", "message"])),
    ("menu_group", Many("MenuGroup", &["path"])),
    ("eyes_only", Struct("Gate", GATE)),
    ("read_only_unless", Struct("Gate", GATE)),
    ("step_up", Struct("StepUp", &[])),
    ("summary", Struct("Summary", &["by"])),
    ("tone_when", Many("ToneWhen", &["expression", "tone"])),
];

pub const FIELD: Table = &[
    ("label", Value),
    ("help", Value),
    ("placeholder", Value),
    ("autocomplete", Value),
    ("colspan", Value),
    ("slider_min", Value),
    ("slider_max", Value),
    ("stereotype", Value),
    ("kpi", Value),
    ("timestamp", Value),
    ("hidden", Value),
    ("disabled", Value),
    ("options_layout", Value),
    ("field_style", Value),
    ("div_style", Value),
    ("column_width", Value),
    ("frozen", Value),
    ("line", Value),
    ("tooltip", Value),
    ("aggregate", Value),
    ("step", Value),
    ("required", Flag),
    ("ignored", Flag),
    ("multiline", Flag),
    ("password", Flag),
    ("plain_text", Flag),
    ("read_only", Flag),
    ("use_radio_buttons", Flag),
    ("bulleted_list", Flag),
    ("allow_custom_value", Flag),
    ("not_creatable", Flag),
    ("not_deletable", Flag),
    ("separator_before", Flag),
    ("signature", Flag),
    ("photo_capture", Flag),
    ("lookup", Flag),
    ("searchable", Flag),
    ("inline", Flag),
    ("participates_in_host_save", Flag),
    ("version", Flag),
    ("row_status", Flag),
    ("details", Flag),
    ("inline_editing", Flag),
    ("hidden_in_list", Flag),
    ("hidden_in_view", Flag),
    ("hidden_in_editor", Flag),
    ("hidden_in_create", Flag),
    ("generated_value", Flag),
    ("editable_only_when_creating", Flag),
    ("edit_in_drawer", Flag),
    ("range_filter", Flag),
    ("widget", Flag),
    ("page_avatar", Flag),
    ("page_header", Flag),
    ("page_footer", Flag),
    ("state_only", Flag),
    ("money", Flag),
    ("date", Kind("Date")),
    ("date_time", Kind("DateTime")),
    ("time", Kind("Time")),
    ("section", Struct("Section", &["caption"])),
    ("tab", Struct("Tab", &["name"])),
    ("min", Struct("Bound", &["value", "message"])),
    ("max", Struct("Bound", &["value", "message"])),
    ("length", Struct("Length", &["min", "max", "message"])),
    ("pattern", Struct("Pattern", &["regexp", "message"])),
    ("text_field", Struct("TextField", &["container"])),
    ("header_badge", Struct("HeaderBadge", &["label", "color"])),
    ("tree_select", Struct("TreeSelect", &[])),
    ("file_upload", Struct("FileUpload", &["accept"])),
    ("on_row_selected", Struct("RowSelected", &["method", "shortcut"])),
    ("notice", Struct("Notice", &["theme"])),
    ("status", Struct("ValueMap", &["mappings", "default"])),
    ("mapped_value", Struct("ValueMap", &["mappings", "default"])),
    ("multilingual", Struct("Multilingual", &["languages"])),
    ("detail_form", Struct("DetailForm", &["position"])),
    ("rest_options", Struct("RestOptions", &["source"])),
    ("link_to", Struct("LinkTo", &["href"])),
    ("primary_column", Struct("PrimaryColumn", &["caption", "leading"])),
    ("priority", Struct("Priority", &["value", "identifier"])),
    ("group_by", Struct("GroupBy", &["display"])),
    ("summary", Struct("Summary", &["by"])),
    ("main_filter", Struct("MainFilter", &[])),
    ("subresource", Struct("Subresource", &["tab"])),
    ("panel", Struct("Panel", &["title"])),
    ("content_slot", Struct("ContentSlot", &["key", "fallback"])),
    ("tone_when", Many("ToneWhen", &["expression", "tone"])),
    ("icon_for", Many("IconFor", &["value", "icon"])),
    ("field_action", Many("FieldAction", &["method", "label", "icon"])),
    ("eyes_only", Struct("Gate", GATE)),
    ("read_only_unless", Struct("Gate", GATE)),
    ("disabled_unless", Struct("Gate", GATE)),
];

pub const METHOD: Table = &[
    ("button", Struct("Button", &["label"])),
    ("toolbar", Struct("Toolbar", &["label"])),
    ("action", Struct("ActionOptions", &[])),
    ("handler", Flag),
    ("fab", Struct("Fab", &["icon", "label"])),
    ("list_toolbar_button", Struct("ListToolbarButton", &["label"])),
    ("group_action", Value),
    ("view_toolbar_button", Struct("ViewToolbarButton", &["label"])),
    ("wizard_completion", Struct("WizardCompletion", &["label"])),
    ("menu_item", Struct("MenuItem", &["label"])),
    ("app_context", Struct("AppContext", &["label", "default_value"])),
    ("banner", Struct("Banner", &["theme", "title"])),
    ("rest_action", Struct("RestAction", &["source"])),
    ("kpi", Value),
    ("label", Value),
    ("shortcut", Value),
    ("eyes_only", Struct("Gate", GATE)),
    ("disabled_unless", Struct("Gate", GATE)),
    ("step_up", Struct("StepUp", &[])),
];

/// Text options with a closed set of values, checked when they are written as a literal.
const CHOICES: &[(&str, &str, &[&str])] = &[
    ("page_width", "", &["fixed", "fullWidth", "edgeToEdge"]),
    ("level", "", &["collection", "record"]),
    ("app", "variant", &["AUTO", "TABS", "MENU_ON_TOP", "MENU_ON_LEFT", "HAMBURGER_MENU", "HAMBURGER_SECTIONS", "TILES", "RAIL"]),
    ("app", "layout", &["SINGLE_SLOT", "SPLIT"]),
    ("app", "page_width", &["fixed", "fullWidth", "edgeToEdge"]),
    ("app", "density", &["compact", "dense", "default"]),
    ("app", "back_link", &["parent", "none"]),
    ("app", "default_color_scheme", &["light", "dark", "system"]),
    ("form_layout", "labels_aside", &["AUTO", "ASIDE", "TOP"]),
    ("trigger", "on", &["OnLoad", "OnSuccess", "OnError", "OnValueChange", "OnCustomEvent"]),
    ("subscribe_to", "source", &["DOCUMENT", "COMPONENT", "SELF"]),
    ("section", "panel_width", &["AUTO", "NARROW", "MEDIUM", "WIDE"]),
    ("tab", "load", &["EAGER", "ON_OPEN"]),
    ("button", "selection", &["any", "none", "one", "many"]),
    ("toolbar", "selection", &["any", "none", "one", "many"]),
    ("list_toolbar_button", "selection", &["any", "none", "one", "many"]),
    ("banner", "theme", &["INFO", "SUCCESS", "WARNING", "DANGER"]),
    ("aggregate", "", &["sum", "avg", "min", "max", "count"]),
    ("frozen", "", &["start", "end"]),
];

/// One written option: `name`, `name = value` or `name(arguments)`.
pub struct Written {
    pub name: Ident,
    value: Option<Expr>,
    arguments: Option<Punctuated<Argument, Token![,]>>,
}

pub struct Argument {
    name: Option<Ident>,
    value: Expr,
}

impl Parse for Argument {
    fn parse(input: ParseStream) -> syn::Result<Self> {
        let named = input.peek(Ident) && input.peek2(Token![=]) && !input.peek2(Token![==]);
        let name = if named {
            let name = input.parse()?;
            input.parse::<Token![=]>()?;
            Some(name)
        } else {
            None
        };
        Ok(Self { name, value: input.parse()? })
    }
}

impl Parse for Written {
    fn parse(input: ParseStream) -> syn::Result<Self> {
        let name = input.parse()?;
        let (mut value, mut arguments) = (None, None);
        if input.peek(Token![=]) {
            input.parse::<Token![=]>()?;
            value = Some(input.parse()?);
        } else if input.peek(syn::token::Paren) {
            let content;
            syn::parenthesized!(content in input);
            arguments = Some(Punctuated::parse_terminated(&content)?);
        }
        Ok(Self { name, value, arguments })
    }
}

impl Written {
    /// The attribute `#[button("Save", order = 1)]`, read as the option `button("Save", order = 1)`.
    pub fn of_attribute(attribute: &syn::Attribute) -> syn::Result<Self> {
        let name = attribute.path().require_ident()?.clone();
        let (mut value, mut arguments) = (None, None);
        match &attribute.meta {
            syn::Meta::Path(_) => {}
            syn::Meta::NameValue(nv) => value = Some(nv.value.clone()),
            syn::Meta::List(list) => arguments = Some(list.parse_args_with(Punctuated::parse_terminated)?),
        }
        Ok(Self { name, value, arguments })
    }

    /// The statement that sets this option on `m`.
    pub fn assign(&self, table: Table) -> syn::Result<TokenStream> {
        let name = &self.name;
        let written = name.to_string();
        let Some((_, shape)) = table.iter().find(|(n, _)| *n == written) else {
            return Err(unknown(name, table));
        };
        let span = name.span();
        Ok(match shape {
            Flag => match self.single()? {
                Some(value) => quote!(m.#name = ::mateu::__private::Assign::assign(#value);),
                None => quote_spanned!(ours(span)=> m.#name = ::mateu::__private::Assign::assign(true);),
            },
            Value => match self.single()? {
                Some(value) => {
                    check_choice(&written, "", value)?;
                    let value = assigned(value);
                    quote!(m.#name = ::core::option::Option::Some(#value);)
                }
                None => quote_spanned!(ours(span)=> m.#name = ::core::option::Option::Some(::core::default::Default::default());),
            },
            Kind(kind) => {
                self.bare()?;
                let kind = Ident::new(kind, span);
                quote_spanned!(ours(span)=> m.kind = ::mateu::meta::Kind::#kind;)
            }
            Struct(ty, positional) => {
                let built = self.build(&written, ty, positional)?;
                quote!(m.#name = ::core::option::Option::Some(#built);)
            }
            Many(ty, positional) => {
                let built = self.build(&written, ty, positional)?;
                quote!(m.#name.push(#built);)
            }
            Pairs => {
                let pairs = self.arguments.iter().flatten().map(|a| pair(&a.value)).collect::<syn::Result<Vec<_>>>()?;
                quote!(m.#name = ::std::vec![#(#pairs),*];)
            }
        })
    }

    fn bare(&self) -> syn::Result<()> {
        match (&self.value, &self.arguments) {
            (None, None) => Ok(()),
            _ => Err(syn::Error::new(self.name.span(), format!("`{}` takes no value", self.name))),
        }
    }

    fn single(&self) -> syn::Result<Option<&Expr>> {
        if let Some(arguments) = &self.arguments {
            return match arguments.first() {
                Some(Argument { name: None, value }) if arguments.len() == 1 => Ok(Some(value)),
                _ => Err(syn::Error::new(self.name.span(), format!("`{}` takes one value", self.name))),
            };
        }
        Ok(self.value.as_ref())
    }

    fn build(&self, option: &str, ty: &str, positional: &[&str]) -> syn::Result<TokenStream> {
        let ty = Ident::new(ty, Span::call_site());
        let mut members = Vec::new();
        let mut next = positional.iter();
        let mut push = |name: Ident, value: &Expr| -> syn::Result<()> {
            check_choice(option, &name.to_string(), value)?;
            let value = assigned(value);
            members.push(quote!(#name: #value));
            Ok(())
        };
        let mut positioned = |value: &Expr| match next.next() {
            Some(name) => Ok(Ident::new(name, value.span())),
            None => Err(syn::Error::new_spanned(value, format!("`{option}` takes no more unnamed values: write `name = value`"))),
        };
        if let Some(value) = &self.value {
            push(positioned(value)?, value)?;
        }
        for argument in self.arguments.iter().flatten() {
            let name = match &argument.name {
                Some(name) => name.clone(),
                None => positioned(&argument.value)?,
            };
            push(name, &argument.value)?;
        }
        Ok(quote!(#[allow(clippy::needless_update)] ::mateu::meta::#ty { #(#members,)* ..::core::default::Default::default() }))
    }
}

/// `value` converted to the member it goes to; a list of pairs is written `[("OPEN", "WARNING")]`.
fn assigned(value: &Expr) -> TokenStream {
    if let Expr::Path(path) = value
        && let Some(name) = path.path.get_ident()
        && name.to_string().starts_with(|c: char| c.is_uppercase())
        && name.to_string().contains(|c: char| c.is_lowercase())
    {
        // A type, as in `menu_item(view = Orders)`.
        return quote_spanned!(value.span()=> ::core::option::Option::Some(<#path as ::mateu::Model>::describe));
    }
    let span = match value {
        Expr::Unary(ExprUnary { op: UnOp::Neg(_), expr, .. }) => expr.span(),
        _ => value.span(),
    };
    let value = wide(value);
    quote_spanned!(span=> ::mateu::__private::Assign::assign(#value))
}

/// A number with no type is an `i32`: one that does not fit is written with its own.
fn wide(value: &Expr) -> Expr {
    let mut value = value.clone();
    let inner = match &mut value {
        Expr::Unary(ExprUnary { op: UnOp::Neg(_), expr, .. }) => &mut **expr,
        other => other,
    };
    if let Expr::Lit(ExprLit { lit: Lit::Int(n), .. }) = inner
        && n.suffix().is_empty()
        && n.base10_parse::<i64>().is_ok_and(|n| i32::try_from(n).is_err())
    {
        *n = syn::LitInt::new(&format!("{}i64", n.base10_digits()), n.span());
    }
    value
}

fn pair(value: &Expr) -> syn::Result<TokenStream> {
    match value {
        Expr::Tuple(tuple) if tuple.elems.len() == 2 => {
            let (a, b) = (assigned(&tuple.elems[0]), assigned(&tuple.elems[1]));
            Ok(quote!((#a, #b)))
        }
        _ => Err(syn::Error::new_spanned(value, "expected a pair: (\"…\", \"…\")")),
    }
}

fn check_choice(option: &str, member: &str, value: &Expr) -> syn::Result<()> {
    let Some((_, _, choices)) = CHOICES.iter().find(|(o, m, _)| *o == option && *m == member) else {
        return Ok(());
    };
    if let Expr::Lit(ExprLit { lit: Lit::Str(text), .. }) = value
        && !choices.contains(&text.value().as_str())
    {
        return Err(syn::Error::new_spanned(value, format!("expected one of: {}", choices.join(", "))));
    }
    Ok(())
}

fn unknown(name: &Ident, table: Table) -> syn::Error {
    let written = name.to_string();
    let closest = table.iter().map(|(n, _)| (distance(&written, n), *n)).min();
    let hint = match closest {
        Some((d, n)) if d <= 1 + written.len() / 4 => format!("did you mean `{n}`?"),
        _ => format!("expected one of: {}", table.iter().map(|(n, _)| *n).collect::<Vec<_>>().join(", ")),
    };
    syn::Error::new_spanned(name.to_token_stream(), format!("unknown option `{written}`: {hint}"))
}

/// Edit distance where swapping two neighbours counts once: most typos are that.
fn distance(a: &str, b: &str) -> usize {
    let (a, b): (Vec<char>, Vec<char>) = (a.chars().collect(), b.chars().collect());
    let mut d = vec![vec![0; b.len() + 1]; a.len() + 1];
    for i in 0..=a.len() {
        for j in 0..=b.len() {
            if i == 0 || j == 0 {
                d[i][j] = i + j;
                continue;
            }
            let cost = usize::from(a[i - 1] != b[j - 1]);
            d[i][j] = (d[i - 1][j] + 1).min(d[i][j - 1] + 1).min(d[i - 1][j - 1] + cost);
            if i > 1 && j > 1 && a[i - 1] == b[j - 2] && a[i - 2] == b[j - 1] {
                d[i][j] = d[i][j].min(d[i - 2][j - 2] + 1);
            }
        }
    }
    d[a.len()][b.len()]
}

/// The place of a token, for the names of the generated code: one that comes through another macro has names of its own.
fn ours(span: proc_macro2::Span) -> proc_macro2::Span {
    span.resolved_at(proc_macro2::Span::call_site())
}
