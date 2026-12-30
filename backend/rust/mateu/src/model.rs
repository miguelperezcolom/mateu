//! A screen with its type erased: what the core works on, and what the macros implement.

use crate::component::Component;
use crate::effect::{ActionError, Call, Effect};
use crate::meta::{Kind, TypeMeta};
use crate::{AppPage, Page, RequestContext};
use serde_json::{Map, Number, Value};
use std::any::Any;
use std::collections::BTreeMap;
use std::pin::Pin;

/// The answer of a method run by its id; `None` when no method that runs has that id.
pub type Running<'a> = Pin<Box<dyn Future<Output = Option<Result<Effect, ActionError>>> + Send + 'a>>;

/// A `#[ui]` or `#[model]` struct. The macros implement it: nobody writes it by hand.
pub trait Model: Any + Send + Sync {
    fn describe() -> &'static TypeMeta
    where
        Self: Sized;
    fn meta(&self) -> &'static TypeMeta;
    fn field(&self, id: &str) -> Option<&dyn AnyField>;
    fn field_mut(&mut self, id: &str) -> Option<&mut dyn AnyField>;
    fn hooks(&self) -> &dyn Page;
    /// Its `Page::opened`.
    fn open(&mut self, request: &RequestContext);
    fn facets(&self) -> Facets<'_>;
    /// Its `Wizard`, to move between its steps.
    fn steps(&mut self) -> Option<&mut dyn crate::wizard::Wizard>;
    /// Its `Display`, when it has one.
    fn text(&self) -> Option<String>;
    fn run<'a>(&'a mut self, id: &'a str, call: &'a Call) -> Running<'a>;
    /// The value of a method that shows something (`#[banner]`, `#[kpi]`).
    fn read(&self, id: &str) -> Option<Value>;
    fn as_any(&self) -> &dyn Any;
}

impl std::fmt::Debug for dyn Model {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(self.meta().name)
    }
}

/// The families of screens a type belongs to, by the traits it implements.
#[derive(Clone, Copy, Default)]
pub struct Facets<'a> {
    pub app: Option<&'a dyn AppPage>,
    pub listing: Option<&'a dyn crate::listing::AnyListing>,
    pub wizard: Option<&'a dyn crate::wizard::Wizard>,
    pub draftable: Option<&'a dyn crate::wizard::AnyDraftable>,
    pub crud: Option<&'a dyn crate::listing::AnyCrud>,
    pub navigable: Option<&'a dyn crate::listing::AnyNavigable>,
    pub editable: Option<&'a dyn crate::listing::AnyEditable>,
    pub creatable: Option<&'a dyn crate::listing::AnyCreatable>,
    pub deletable: Option<&'a dyn crate::listing::AnyDeletable>,
    pub audited: Option<&'a dyn crate::listing::AnyAudited>,
    pub editable_view: Option<&'a dyn crate::editable::AnyEditableView>,
    pub collection: Option<&'a dyn crate::collection::AnyCollection>,
    pub notifications: Option<&'a dyn crate::inbox::AnyNotifications>,
    pub global_search: Option<&'a dyn crate::inbox::AnyGlobalSearch>,
}

/// A type a field can have. Implement it (or derive `Choices` for an enum) to use your own.
#[diagnostic::on_unimplemented(
    message = "`{Self}` cannot be a field of a screen",
    note = "use a text, a number, a bool, an Option or a Vec of them, an enum with #[derive(Choices)], a #[model] struct or a Component",
    note = "dates are `chrono`'s with the feature `chrono` of mateu, or a String with #[field(date)]",
    note = "for a type of your own, implement `mateu::FieldValue`; one of another crate goes inside a type of yours; #[field(ignored)] leaves the field out"
)]
pub trait FieldValue: Sized + Send + Sync + 'static {
    /// Whether "no value" is one of its values.
    const NULLABLE: bool = false;
    fn kind() -> Kind;
    fn to_wire(&self) -> Value;
    /// `None` when `value` is not one of its values: the field keeps the one it has.
    fn from_wire(value: &Value) -> Option<Self>;
    /// A value to start from, for the types that are edited by parts.
    fn blank() -> Option<Self> {
        None
    }
    fn model(&self) -> Option<&dyn Model> {
        None
    }
    fn model_mut(&mut self) -> Option<&mut dyn Model> {
        None
    }
    fn rows(&self) -> Option<Vec<&dyn Model>> {
        None
    }
    /// Sets the rows of a list of structs: each is the one that was at that place, or a new one, and `fill` changes it.
    fn set_rows(&mut self, _over: &[Option<usize>], _fill: &mut dyn FnMut(usize, &mut dyn Model)) {}
    fn component(&self) -> Option<&Component> {
        None
    }
}

/// `FieldValue` with its type erased.
pub trait AnyField: Send + Sync {
    fn to_wire(&self) -> Value;
    /// Whether the value was one of its own.
    fn assign(&mut self, value: &Value) -> bool;
    fn model(&self) -> Option<&dyn Model>;
    fn model_mut(&mut self) -> Option<&mut dyn Model>;
    fn rows(&self) -> Option<Vec<&dyn Model>>;
    fn set_rows(&mut self, over: &[Option<usize>], fill: &mut dyn FnMut(usize, &mut dyn Model));
    fn component(&self) -> Option<&Component>;
}

impl<T: FieldValue> AnyField for T {
    fn to_wire(&self) -> Value {
        FieldValue::to_wire(self)
    }
    fn assign(&mut self, value: &Value) -> bool {
        if is_rounded(value) && looks_the_same(&FieldValue::to_wire(self), value) {
            return true;
        }
        match T::from_wire(value) {
            Some(value) => {
                *self = value;
                true
            }
            None => false,
        }
    }
    fn model(&self) -> Option<&dyn Model> {
        FieldValue::model(self)
    }
    fn model_mut(&mut self) -> Option<&mut dyn Model> {
        FieldValue::model_mut(self)
    }
    fn rows(&self) -> Option<Vec<&dyn Model>> {
        FieldValue::rows(self)
    }
    fn set_rows(&mut self, over: &[Option<usize>], fill: &mut dyn FnMut(usize, &mut dyn Model)) {
        FieldValue::set_rows(self, over, fill)
    }
    fn component(&self) -> Option<&Component> {
        FieldValue::component(self)
    }
}

/// Whether it has an integer a browser cannot hold: above 2^53 it has only the nearest one, and sends that.
fn is_rounded(value: &Value) -> bool {
    match value {
        Value::Number(n) => n.as_f64().is_some_and(|n| n.fract() == 0.0 && n.abs() >= 9_007_199_254_740_992.0),
        Value::Array(items) => items.iter().any(is_rounded),
        Value::Object(members) => members.values().any(is_rounded),
        _ => false,
    }
}

/// Whether a browser that was sent `own` sends `posted` back when nobody touched it.
fn looks_the_same(own: &Value, posted: &Value) -> bool {
    match (own, posted) {
        (Value::Number(a), Value::Number(b)) => a.as_f64() == b.as_f64(),
        (Value::Array(a), Value::Array(b)) => a.len() == b.len() && a.iter().zip(b).all(|(a, b)| looks_the_same(a, b)),
        (Value::Object(a), Value::Object(b)) => a.len() == b.len() && a.iter().all(|(k, a)| b.get(k).is_some_and(|b| looks_the_same(a, b))),
        _ => own == posted,
    }
}

impl FieldValue for String {
    fn kind() -> Kind {
        Kind::Text
    }
    fn to_wire(&self) -> Value {
        Value::from(self.as_str())
    }
    fn from_wire(value: &Value) -> Option<Self> {
        match value {
            Value::Null => Some(String::new()),
            Value::String(text) => Some(text.clone()),
            Value::Bool(_) | Value::Number(_) => Some(value.to_string()),
            _ => None,
        }
    }
}

impl FieldValue for bool {
    fn kind() -> Kind {
        Kind::Bool
    }
    fn to_wire(&self) -> Value {
        Value::from(*self)
    }
    fn from_wire(value: &Value) -> Option<Self> {
        Some(value == &Value::Bool(true) || value.as_str() == Some("true"))
    }
}

/// A number as the browser may send it: itself, or its text.
fn number(value: &Value) -> Option<f64> {
    match value {
        Value::Number(n) => n.as_f64(),
        Value::String(text) if !text.trim().is_empty() => text.trim().parse().ok().filter(|n: &f64| n.is_finite()),
        _ => None,
    }
}

macro_rules! integers {
    ($($ty:ty)*) => {$(
        impl FieldValue for $ty {
            fn kind() -> Kind {
                Kind::Integer
            }
            fn to_wire(&self) -> Value {
                Value::from(*self)
            }
            fn from_wire(value: &Value) -> Option<Self> {
                let exact = match value {
                    Value::Number(n) => n.as_i64().map(i128::from).or(n.as_u64().map(i128::from)),
                    Value::String(text) => text.trim().parse().ok(),
                    _ => None,
                };
                let whole = exact.or_else(|| number(value).map(|n| n.trunc() as i128))?;
                <$ty>::try_from(whole).ok()
            }
        }
    )*};
}
integers!(i8 i16 i32 i64 u8 u16 u32 u64 usize isize);

macro_rules! numbers {
    ($($ty:ty)*) => {$(
        impl FieldValue for $ty {
            fn kind() -> Kind {
                Kind::Number
            }
            fn to_wire(&self) -> Value {
                // By its text: the f64 nearest to an f32 has digits that nobody wrote.
                plain_number(self.to_string().parse().unwrap_or(f64::NAN))
            }
            fn from_wire(value: &Value) -> Option<Self> {
                number(value).map(|n| n as $ty).filter(|n| n.is_finite())
            }
        }
    )*};
}
numbers!(f32 f64);

/// `120.0` is written `120`: the wire's numbers are JSON's, which know no integers.
pub(crate) fn plain_number(n: f64) -> Value {
    if n.fract() == 0.0 && n.abs() < 9_007_199_254_740_992.0 { Value::from(n as i64) } else { Number::from_f64(n).map_or(Value::Null, Value::Number) }
}

impl<T: FieldValue> FieldValue for Option<T> {
    const NULLABLE: bool = true;
    fn kind() -> Kind {
        T::kind()
    }
    fn to_wire(&self) -> Value {
        self.as_ref().map_or(Value::Null, T::to_wire)
    }
    fn from_wire(value: &Value) -> Option<Self> {
        let blank = value.as_str().is_some_and(|s| s.trim().is_empty()) && !matches!(T::kind(), Kind::Text);
        if value.is_null() || blank { Some(None) } else { T::from_wire(value).map(Some) }
    }
    fn blank() -> Option<Self> {
        Some(None)
    }
    fn model(&self) -> Option<&dyn Model> {
        self.as_ref()?.model()
    }
    fn model_mut(&mut self) -> Option<&mut dyn Model> {
        if self.is_none() {
            *self = T::blank();
        }
        self.as_mut()?.model_mut()
    }
    fn rows(&self) -> Option<Vec<&dyn Model>> {
        match self {
            Some(value) => value.rows(),
            None => matches!(T::kind(), Kind::List(_)).then(Vec::new),
        }
    }
    fn set_rows(&mut self, over: &[Option<usize>], fill: &mut dyn FnMut(usize, &mut dyn Model)) {
        if self.is_none() {
            *self = T::blank();
        }
        if let Some(value) = self {
            value.set_rows(over, fill);
        }
    }
    fn component(&self) -> Option<&Component> {
        self.as_ref()?.component()
    }
}

impl<T: FieldValue> FieldValue for Box<T> {
    const NULLABLE: bool = T::NULLABLE;
    fn kind() -> Kind {
        T::kind()
    }
    fn to_wire(&self) -> Value {
        T::to_wire(self)
    }
    fn from_wire(value: &Value) -> Option<Self> {
        T::from_wire(value).map(Box::new)
    }
    fn blank() -> Option<Self> {
        T::blank().map(Box::new)
    }
    fn model(&self) -> Option<&dyn Model> {
        T::model(self)
    }
    fn model_mut(&mut self) -> Option<&mut dyn Model> {
        T::model_mut(self)
    }
    fn component(&self) -> Option<&Component> {
        T::component(self)
    }
}

impl<T: FieldValue> FieldValue for Vec<T> {
    fn kind() -> Kind {
        Kind::List(Box::new(T::kind()))
    }
    fn to_wire(&self) -> Value {
        self.iter().map(T::to_wire).collect()
    }
    fn from_wire(value: &Value) -> Option<Self> {
        match value {
            Value::Null => Some(vec![]),
            Value::Array(items) => items.iter().map(T::from_wire).collect(),
            Value::String(text) => text.split(',').filter(|s| !s.is_empty()).map(|s| T::from_wire(&Value::from(s))).collect(),
            _ => None,
        }
    }
    fn blank() -> Option<Self> {
        Some(vec![])
    }
    fn rows(&self) -> Option<Vec<&dyn Model>> {
        matches!(T::kind(), Kind::Model(_)).then(|| self.iter().filter_map(T::model).collect())
    }
    fn set_rows(&mut self, over: &[Option<usize>], fill: &mut dyn FnMut(usize, &mut dyn Model)) {
        let mut old: Vec<Option<T>> = std::mem::take(self).into_iter().map(Some).collect();
        for (i, from) in over.iter().enumerate() {
            let kept = from.and_then(|at| old.get_mut(at)).and_then(Option::take);
            if let Some(mut row) = kept.or_else(T::blank) {
                if let Some(model) = row.model_mut() {
                    fill(i, model);
                }
                self.push(row);
            }
        }
    }
}

impl FieldValue for BTreeMap<String, String> {
    fn kind() -> Kind {
        Kind::Map
    }
    fn to_wire(&self) -> Value {
        self.iter().map(|(k, v)| (k.clone(), Value::from(v.as_str()))).collect::<Map<_, _>>().into()
    }
    fn from_wire(value: &Value) -> Option<Self> {
        match value {
            Value::Null => Some(Self::new()),
            Value::Object(texts) => texts.iter().filter(|(_, v)| !v.is_null()).map(|(k, v)| Some((k.clone(), v.as_str()?.to_string()))).collect(),
            _ => None,
        }
    }
}

impl FieldValue for Value {
    const NULLABLE: bool = true;
    fn kind() -> Kind {
        Kind::Json
    }
    fn to_wire(&self) -> Value {
        self.clone()
    }
    fn from_wire(value: &Value) -> Option<Self> {
        Some(value.clone())
    }
}

impl FieldValue for Component {
    fn kind() -> Kind {
        Kind::Component
    }
    fn to_wire(&self) -> Value {
        Value::Null
    }
    fn from_wire(_: &Value) -> Option<Self> {
        None
    }
    fn component(&self) -> Option<&Component> {
        Some(self)
    }
}

/// A struct as an object of its fields.
pub fn model_to_wire(model: &dyn Model) -> Value {
    let fields = model.meta().fields.iter().filter(|f| !f.has_no_value());
    fields.filter_map(|f| Some((f.id.to_string(), model.field(f.id)?.to_wire()))).collect::<Map<_, _>>().into()
}
