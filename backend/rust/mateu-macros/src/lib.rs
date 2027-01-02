//! The attribute macros of the `mateu` crate; use them through its prelude.

mod options;

use options::{FIELD, METHOD, PAGE, Written};
use proc_macro2::TokenStream;
use quote::{ToTokens, format_ident, quote, quote_spanned};
use syn::parse::Parser;
use syn::punctuated::Punctuated;
use syn::spanned::Spanned;
use syn::{Data, DeriveInput, Fields, FnArg, ImplItem, ItemImpl, ItemStruct, LitStr, ReturnType, Token};

/// A struct is a screen: `#[ui("/orders", title = "Orders")]`. Its fields are the form.
///
/// The struct needs a value to start from: derive or implement `Default`.
#[proc_macro_attribute]
pub fn ui(args: proc_macro::TokenStream, item: proc_macro::TokenStream) -> proc_macro::TokenStream {
    expand(args.into(), item.into(), true)
}

/// A struct that is part of a screen: a nested form or a row. It takes the options of `#[ui]`, with no route.
#[proc_macro_attribute]
pub fn model(args: proc_macro::TokenStream, item: proc_macro::TokenStream) -> proc_macro::TokenStream {
    expand(args.into(), item.into(), false)
}

fn expand(args: TokenStream, item: TokenStream, routed: bool) -> proc_macro::TokenStream {
    let item_again = item.clone();
    page(args, item, routed)
        .unwrap_or_else(|e| {
            // The struct stays, so the only errors are the ones about what was written.
            let error = e.to_compile_error();
            let stripped = strip_fields(item_again);
            quote!(#error #stripped)
        })
        .into()
}

fn strip_fields(item: TokenStream) -> TokenStream {
    match syn::parse2::<ItemStruct>(item.clone()) {
        Ok(mut s) => {
            for f in &mut s.fields {
                f.attrs.retain(|a| !a.path().is_ident("field"));
            }
            s.into_token_stream()
        }
        Err(_) => item,
    }
}

fn page(args: TokenStream, item: TokenStream, routed: bool) -> syn::Result<TokenStream> {
    let mut item: ItemStruct = syn::parse2(item)?;
    if !item.generics.params.is_empty() {
        return Err(syn::Error::new_spanned(&item.generics, "a screen cannot be generic: the wire names it by its type"));
    }
    let (route, options) = (|input: syn::parse::ParseStream| {
        let route: Option<LitStr> = if input.peek(LitStr) {
            let route = input.parse()?;
            if !input.is_empty() {
                input.parse::<Token![,]>()?;
            }
            Some(route)
        } else {
            None
        };
        Ok((route, Punctuated::<Written, Token![,]>::parse_terminated(input)?))
    })
    .parse2(args)?;
    let route = match (routed, &route) {
        (true, Some(route)) => quote!(m.route = ::core::option::Option::Some(#route.into());),
        (true, None) => return Err(syn::Error::new_spanned(&item.ident, "#[ui] needs the route: #[ui(\"/orders\")]")),
        (false, Some(route)) => return Err(syn::Error::new_spanned(route, "a #[model] has no route; use #[ui] for a screen")),
        (false, None) => quote!(),
    };
    let mut errors = Errors::default();
    let options: Vec<_> = options.iter().filter_map(|o| errors.keep(o.assign(PAGE))).collect();

    let Fields::Named(_) = &item.fields else {
        if matches!(item.fields, Fields::Unit) {
            return Ok(assemble(&item, route, options, vec![], vec![]));
        }
        return Err(syn::Error::new_spanned(&item.fields, "the fields of a screen need names: they are its form"));
    };
    let (mut metas, mut idents) = (vec![], vec![]);
    for field in &mut item.fields {
        let (attributes, others): (Vec<_>, Vec<_>) = std::mem::take(&mut field.attrs).into_iter().partition(|a| a.path().is_ident("field"));
        field.attrs = others;
        let mut sets = vec![];
        let mut ignored = false;
        for attribute in attributes {
            let written = match attribute.parse_args_with(Punctuated::<Written, Token![,]>::parse_terminated) {
                Ok(written) => written,
                Err(e) => {
                    errors.push(e);
                    continue;
                }
            };
            for option in &written {
                ignored |= option.name == "ignored";
                sets.extend(errors.keep(option.assign(FIELD)));
            }
        }
        if ignored {
            continue;
        }
        let Some(ident) = field.ident.clone() else { continue };
        let id = camel(&ident);
        let ty = &field.ty;
        let kind = quote_spanned!(ty.span()=> <#ty as ::mateu::FieldValue>::kind());
        let nullable = quote_spanned!(ty.span()=> <#ty as ::mateu::FieldValue>::NULLABLE);
        let cfg = conditions(&field.attrs);
        metas.push(quote! {
            #cfg
            m.fields.push({
                #[allow(unused_mut)]
                let mut m = ::mateu::meta::FieldMeta::new(#id, #kind, #nullable);
                #(#sets)*
                m
            });
        });
        idents.push((id, ident, cfg));
    }
    errors.finish()?;
    Ok(assemble(&item, route, options, metas, idents))
}

fn assemble(
    item: &ItemStruct,
    route: TokenStream,
    options: Vec<TokenStream>,
    metas: Vec<TokenStream>,
    idents: Vec<(String, syn::Ident, TokenStream)>,
) -> TokenStream {
    let name = &item.ident;
    let type_name = name.to_string();
    let ids: Vec<_> = idents.iter().map(|(id, _, _)| id).collect();
    let facets: Vec<_> = FACETS.iter().map(|f| format_ident!("{f}")).collect();
    let members: Vec<_> = idents.iter().map(|(_, ident, _)| ident).collect();
    let cfgs: Vec<_> = idents.iter().map(|(_, _, cfg)| cfg).collect();
    quote! {
        #item

        const _: () = {
            #[allow(unused_imports)]
            use ::mateu::__private::probe::traits::*;

            impl ::mateu::Model for #name {
                fn describe() -> &'static ::mateu::meta::TypeMeta {
                    static META: ::std::sync::OnceLock<::mateu::meta::TypeMeta> = ::std::sync::OnceLock::new();
                    META.get_or_init(|| {
                        #[allow(unused_mut)]
                        let mut m = ::mateu::meta::TypeMeta::new(#type_name, || ::std::boxed::Box::new(<#name as ::core::default::Default>::default()));
                        m.path = ::core::concat!(::core::module_path!(), "::", #type_name);
                        #route
                        #(#options)*
                        #(#metas)*
                        m.actions = (&::mateu::__private::probe::Probe::<#name>::NEW).actions();
                        m.says_its_name = (&::mateu::__private::probe::Probe::<#name>::NEW).says_its_name();
                        m
                    })
                }
                fn meta(&self) -> &'static ::mateu::meta::TypeMeta {
                    <Self as ::mateu::Model>::describe()
                }
                fn field(&self, id: &str) -> ::core::option::Option<&dyn ::mateu::AnyField> {
                    match id {
                        #(#cfgs #ids => ::core::option::Option::Some(&self.#members),)*
                        _ => ::core::option::Option::None,
                    }
                }
                fn field_mut(&mut self, id: &str) -> ::core::option::Option<&mut dyn ::mateu::AnyField> {
                    match id {
                        #(#cfgs #ids => ::core::option::Option::Some(&mut self.#members),)*
                        _ => ::core::option::Option::None,
                    }
                }
                fn hooks(&self) -> &dyn ::mateu::Page {
                    (&::mateu::__private::probe::Probe::<#name>::NEW).hooks(self)
                }
                fn open(&mut self, request: &::mateu::RequestContext) {
                    (&::mateu::__private::probe::Probe::<#name>::NEW).open(self, request)
                }
                fn facets(&self) -> ::mateu::Facets<'_> {
                    ::mateu::Facets { #(#facets: (&::mateu::__private::probe::Probe::<#name>::NEW).#facets(self)),* }
                }
                fn steps(&mut self) -> ::core::option::Option<&mut dyn ::mateu::wizard::Wizard> {
                    (&::mateu::__private::probe::Probe::<#name>::NEW).steps(self)
                }
                fn text(&self) -> ::core::option::Option<::std::string::String> {
                    (&::mateu::__private::probe::Probe::<#name>::NEW).text(self)
                }
                fn run<'a>(&'a mut self, id: &'a str, call: &'a ::mateu::Call) -> ::mateu::Running<'a> {
                    (&::mateu::__private::probe::Probe::<#name>::NEW).run(self, id, call)
                }
                fn read(&self, id: &str) -> ::core::option::Option<::mateu::__private::Value> {
                    (&::mateu::__private::probe::Probe::<#name>::NEW).read(self, id)
                }
                fn as_any(&self) -> &dyn ::core::any::Any {
                    self
                }
            }

            impl ::mateu::FieldValue for #name {
                fn kind() -> ::mateu::meta::Kind {
                    ::mateu::meta::Kind::Model(<Self as ::mateu::Model>::describe)
                }
                fn to_wire(&self) -> ::mateu::__private::Value {
                    ::mateu::__private::model_to_wire(self)
                }
                fn from_wire(_: &::mateu::__private::Value) -> ::core::option::Option<Self> {
                    ::core::option::Option::None
                }
                fn blank() -> ::core::option::Option<Self> {
                    ::core::option::Option::Some(::core::default::Default::default())
                }
                fn model(&self) -> ::core::option::Option<&dyn ::mateu::Model> {
                    ::core::option::Option::Some(self)
                }
                fn model_mut(&mut self) -> ::core::option::Option<&mut dyn ::mateu::Model> {
                    ::core::option::Option::Some(self)
                }
            }
        };
    }
}

/// The methods of a screen that the user can start, by attribute: `#[button]`, `#[toolbar]`, `#[action]`,
/// `#[fab]`…; and the ones that show something: `#[banner]`, `#[kpi]`, `#[app_context]`.
///
/// A method that runs may be `async`, may return anything that is `IntoEffect` (or a `Result` of it), and may
/// ask for what the browser sent with arguments that are `FromCall`. No other method can be run from outside.
#[proc_macro_attribute]
pub fn actions(args: proc_macro::TokenStream, item: proc_macro::TokenStream) -> proc_macro::TokenStream {
    let item_again = item.clone();
    action_table(args.into(), item.into())
        .unwrap_or_else(|e| {
            let error = e.to_compile_error();
            let stripped = match syn::parse::<ItemImpl>(item_again) {
                Ok(mut i) => {
                    for item in &mut i.items {
                        if let ImplItem::Fn(f) = item {
                            f.attrs.retain(|a| !is_ours(a));
                        }
                    }
                    i.into_token_stream()
                }
                Err(_) => quote!(),
            };
            quote!(#error #stripped)
        })
        .into()
}

/// The traits a screen may implement besides `Page`: the members of `mateu::Facets`, each with its probe in
/// `mateu/src/probe.rs`.
const FACETS: &[&str] = &[
    "app",
    "listing",
    "wizard",
    "draftable",
    "crud",
    "navigable",
    "editable",
    "creatable",
    "deletable",
    "audited",
    "editable_view",
    "collection",
    "notifications",
    "global_search",
];

/// Shown, not run: these answer a value while the page is drawn.
const READS: &[&str] = &["banner", "kpi", "app_context"];
/// They only qualify another attribute.
const QUALIFIERS: &[&str] = &["label", "shortcut", "eyes_only", "disabled_unless", "rest_action"];

fn is_ours(attribute: &syn::Attribute) -> bool {
    attribute.path().get_ident().is_some_and(|i| METHOD.iter().any(|(n, _)| i == n))
}

fn action_table(args: TokenStream, item: TokenStream) -> syn::Result<TokenStream> {
    if !args.is_empty() {
        return Err(syn::Error::new_spanned(args, "#[actions] takes no options"));
    }
    let mut item: ItemImpl = syn::parse2(item)?;
    if let Some((_, path, _)) = &item.trait_ {
        return Err(syn::Error::new_spanned(path, "#[actions] goes on the type's own `impl`, not on a trait's"));
    }
    let ty = item.self_ty.clone();
    let mut errors = Errors::default();
    let (mut metas, mut runs, mut reads) = (vec![], vec![], vec![]);
    for member in &mut item.items {
        let ImplItem::Fn(f) = member else { continue };
        let (ours, others): (Vec<_>, Vec<_>) = std::mem::take(&mut f.attrs).into_iter().partition(is_ours);
        f.attrs = others;
        if ours.is_empty() {
            continue;
        }
        let written: Vec<_> = ours.iter().filter_map(|a| errors.keep(Written::of_attribute(a))).collect();
        let sets: Vec<_> = written.iter().filter_map(|w| errors.keep(w.assign(METHOD))).collect();
        let name = &f.sig.ident;
        let id = camel(name);
        let is = |set: &[&str]| written.iter().any(|w| set.iter().any(|n| w.name == n));
        let is_read = is(READS);
        if written.iter().all(|w| QUALIFIERS.iter().any(|q| w.name == q)) {
            errors.push(syn::Error::new_spanned(name, "say what this method is: #[button], #[toolbar], #[action], #[fab]…"));
        }
        let mut arguments = f.sig.inputs.iter();
        let receiver = match arguments.next() {
            Some(FnArg::Receiver(r)) if r.reference.is_some() => r,
            _ => {
                errors.push(syn::Error::new_spanned(&f.sig, "an action takes `&self` or `&mut self`"));
                continue;
            }
        };
        let returned = match &f.sig.output {
            ReturnType::Default => quote!(()),
            ReturnType::Type(_, ty) => ty.to_token_stream(),
        };
        let is_context = is(&["app_context"]);
        let choices = if is_context { quote!(m.returns = ::core::option::Option::Some(<#returned as ::mateu::FieldValue>::kind());) } else { quote!() };
        let cfg = conditions(&f.attrs);
        metas.push(quote! {
            #cfg
            all.push({
                #[allow(unused_mut)]
                let mut m = ::mateu::meta::ActionMeta::new(#id);
                #(#sets)*
                #choices
                m
            });
        });
        if is_read {
            if receiver.mutability.is_some() || f.sig.asyncness.is_some() || arguments.next().is_some() {
                errors.push(syn::Error::new_spanned(&f.sig, "a value the page shows is read with `fn(&self)`, neither async nor with arguments"));
                continue;
            }
            reads.push(quote_spanned!(f.sig.output.span()=> #cfg #id => ::core::option::Option::Some(::mateu::FieldValue::to_wire(&self.#name())),));
            continue;
        }
        let mut names = vec![];
        let mut takes = vec![];
        for (i, argument) in arguments.enumerate() {
            let FnArg::Typed(argument) = argument else { continue };
            let bound = format_ident!("argument_{i}");
            let ty = &argument.ty;
            takes.push(quote_spanned! {ty.span()=>
                let #bound = match <#ty as ::mateu::FromCall<'_>>::from_call(call) {
                    ::core::result::Result::Ok(value) => value,
                    ::core::result::Result::Err(error) => return ::core::option::Option::Some(::core::result::Result::Err(error)),
                };
            });
            names.push(bound);
        }
        let wait = f.sig.asyncness.map(|_| quote!(.await));
        let effect = quote_spanned!(f.sig.output.span()=> ::core::option::Option::Some(::mateu::IntoEffect::into_effect(returned)));
        runs.push(quote! {
            #cfg
            #id => {
                #(#takes)*
                let returned = self.#name(#(#names),*)#wait;
                #effect
            }
        });
    }
    errors.finish()?;
    Ok(quote! {
        #item

        #[allow(clippy::unit_arg, clippy::let_unit_value, unused_variables)]
        impl ::mateu::__private::OneActionsBlockForEachType for #ty {
            fn actions() -> ::std::vec::Vec<::mateu::meta::ActionMeta> {
                #[allow(unused_mut, clippy::vec_init_then_push)]
                {
                    let mut all = ::std::vec::Vec::new();
                    #(#metas)*
                    all
                }
            }
            fn run<'a>(&'a mut self, id: &'a str, call: &'a ::mateu::Call) -> ::mateu::Running<'a> {
                ::std::boxed::Box::pin(async move {
                    match id {
                        #(#runs)*
                        _ => ::core::option::Option::None,
                    }
                })
            }
            fn read(&self, id: &str) -> ::core::option::Option<::mateu::__private::Value> {
                match id {
                    #(#reads)*
                    _ => ::core::option::Option::None,
                }
            }
        }
    })
}

/// An enum with no data is a choice: a select, a radio group, a multi-select in a `Vec`.
///
/// On the wire a variant is its name in SCREAMING_SNAKE_CASE; `#[choice("other", label = "…")]` changes it.
#[proc_macro_derive(Choices, attributes(choice))]
pub fn choices(item: proc_macro::TokenStream) -> proc_macro::TokenStream {
    choice_table(item.into()).unwrap_or_else(|e| e.to_compile_error()).into()
}

fn choice_table(item: TokenStream) -> syn::Result<TokenStream> {
    let item: DeriveInput = syn::parse2(item)?;
    let Data::Enum(data) = &item.data else {
        return Err(syn::Error::new_spanned(&item.ident, "Choices is for enums"));
    };
    let name = &item.ident;
    let (mut variants, mut values, mut labels) = (vec![], vec![], vec![]);
    for variant in &data.variants {
        if !matches!(variant.fields, Fields::Unit) {
            return Err(syn::Error::new_spanned(&variant.fields, "a choice carries no data"));
        }
        let mut value = screaming(&variant.ident.to_string());
        let mut label = quote!(::core::option::Option::None);
        for attribute in variant.attrs.iter().filter(|a| a.path().is_ident("choice")) {
            attribute.parse_args_with(|input: syn::parse::ParseStream| {
                while !input.is_empty() {
                    if input.peek(LitStr) {
                        value = input.parse::<LitStr>()?.value();
                    } else {
                        let key: syn::Ident = input.parse()?;
                        if key != "label" {
                            return Err(syn::Error::new_spanned(key, "expected the wire value or `label = \"…\"`"));
                        }
                        input.parse::<Token![=]>()?;
                        let text: LitStr = input.parse()?;
                        label = quote!(::core::option::Option::Some(#text));
                    }
                    if !input.is_empty() {
                        input.parse::<Token![,]>()?;
                    }
                }
                Ok(())
            })?;
        }
        variants.push(&variant.ident);
        values.push(value);
        labels.push(label);
    }
    // A name that is already some variant's wire value keeps meaning that one.
    let names: Vec<_> = variants.iter().map(|v| v.to_string()).map(|v| if values.contains(&v) { format!("\0{v}") } else { v }).collect();
    Ok(quote! {
        impl ::mateu::FieldValue for #name {
            fn kind() -> ::mateu::meta::Kind {
                ::mateu::meta::Kind::Choice(&[#(::mateu::meta::Choice { value: #values, label: #labels }),*])
            }
            fn to_wire(&self) -> ::mateu::__private::Value {
                match self { #(Self::#variants => ::mateu::__private::Value::from(#values),)* }
            }
            fn from_wire(value: &::mateu::__private::Value) -> ::core::option::Option<Self> {
                // The wire value, or the variant as it is written in Rust: what `{:?}` puts in an address.
                match value.as_str()? {
                    #(#values => ::core::option::Option::Some(Self::#variants),)*
                    #(#names => ::core::option::Option::Some(Self::#variants),)*
                    _ => ::core::option::Option::None,
                }
            }
        }
    })
}

/// The `#[cfg]` of a field or a method, for what is written about it.
fn conditions(attributes: &[syn::Attribute]) -> TokenStream {
    let ours = attributes.iter().filter(|a| a.path().is_ident("cfg"));
    quote!(#(#ours)*)
}

fn camel(ident: &syn::Ident) -> String {
    let name = ident.to_string();
    let name = name.strip_prefix("r#").unwrap_or(&name).trim_start_matches('_');
    let mut words = name.split('_').filter(|w| !w.is_empty());
    let mut out = words.next().unwrap_or_default().to_string();
    for word in words {
        let mut chars = word.chars();
        out.extend(chars.next().into_iter().flat_map(char::to_uppercase));
        out.push_str(chars.as_str());
    }
    out
}

fn screaming(name: &str) -> String {
    let mut out = String::new();
    let mut previous = '_';
    for c in name.chars() {
        if c.is_uppercase() && (previous.is_lowercase() || previous.is_ascii_digit()) {
            out.push('_');
        }
        out.extend(c.to_uppercase());
        previous = c;
    }
    out
}

/// Every mistake is reported at once, each on its own token.
#[derive(Default)]
struct Errors(Option<syn::Error>);

impl Errors {
    fn push(&mut self, error: syn::Error) {
        match &mut self.0 {
            Some(first) => first.combine(error),
            None => self.0 = Some(error),
        }
    }
    fn keep<T>(&mut self, result: syn::Result<T>) -> Option<T> {
        result.map_err(|e| self.push(e)).ok()
    }
    fn finish(self) -> syn::Result<()> {
        self.0.map_or(Ok(()), Err)
    }
}
