//! The dates of `chrono` as fields (feature `chrono`).

use crate::meta::Kind;
use crate::model::FieldValue;
use chrono::{NaiveDate, NaiveDateTime, NaiveTime};
use serde_json::Value;

macro_rules! dates {
    ($($ty:ty: $kind:ident, $write:literal, [$($read:literal),*];)*) => {$(
        impl FieldValue for $ty {
            fn kind() -> Kind {
                Kind::$kind
            }
            fn to_wire(&self) -> Value {
                self.format($write).to_string().into()
            }
            fn from_wire(value: &Value) -> Option<Self> {
                let text = value.as_str()?.trim();
                [$($read),*].into_iter().find_map(|format| Self::parse_from_str(text, format).ok())
            }
        }
    )*};
}
dates! {
    NaiveDate: Date, "%Y-%m-%d", ["%Y-%m-%d"];
    NaiveDateTime: DateTime, "%Y-%m-%dT%H:%M:%S%.f", ["%Y-%m-%dT%H:%M:%S%.f", "%Y-%m-%dT%H:%M"];
    NaiveTime: Time, "%H:%M:%S%.f", ["%H:%M:%S%.f", "%H:%M"];
}
