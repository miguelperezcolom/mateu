//! The JSON a Mateu renderer reads, as Rust types generated from the shared wire schema.
//!
//! Every member is optional: on the wire an absent member and one at its default mean the same.

// The macros take `Vec<Struct>`-shaped types from the generator as they come.
#[allow(clippy::all)]
#[rustfmt::skip]
mod generated;

pub use generated::*;

macro_rules! wire_object {
    ($name:ident $tag:literal { $($member:ident $key:literal: $type:ty,)* }) => {
        #[derive(Debug, Clone, PartialEq, serde::Serialize, serde::Deserialize)]
        pub struct $name {
            #[serde(rename = "type", default)]
            wire_type: String,
            $(#[serde(rename = $key, default, skip_serializing_if = "Option::is_none")]
            pub $member: Option<$type>,)*
        }
        impl Default for $name {
            fn default() -> Self {
                Self { wire_type: $tag.into(), $($member: None,)* }
            }
        }
        wire_object! { @setters $name { $($member: $type,)* } }
    };
    ($name:ident { $($member:ident $key:literal: $type:ty,)* }) => {
        #[derive(Debug, Clone, PartialEq, Default, serde::Serialize, serde::Deserialize)]
        pub struct $name {
            $(#[serde(rename = $key, default, skip_serializing_if = "Option::is_none")]
            pub $member: Option<$type>,)*
        }
        wire_object! { @setters $name { $($member: $type,)* } }
    };
    (@setters $name:ident { $($member:ident: $type:ty,)* }) => {
        impl $name {
            pub fn new() -> Self {
                Self::default()
            }
            $(pub fn $member(mut self, value: impl Into<$type>) -> Self {
                self.$member = Some(value.into());
                self
            })*
        }
    };
}

macro_rules! wire_enum {
    ($name:ident { $($variant:ident = $value:literal,)* }) => {
        #[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
        pub enum $name { $(#[serde(rename = $value)] $variant,)* }
        impl $name {
            pub fn as_str(self) -> &'static str {
                match self { $(Self::$variant => $value,)* }
            }
        }
    };
}

macro_rules! wire_union {
    ($name:ident { $($tag:ident($type:ident),)* }) => {
        #[derive(Debug, Clone, PartialEq, serde::Serialize)]
        #[serde(untagged)]
        pub enum $name { $($tag(Box<$type>),)* }
        impl<'de> serde::Deserialize<'de> for $name {
            fn deserialize<D: serde::Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
                use serde::de::Error;
                let value = Value::deserialize(deserializer)?;
                match value["type"].as_str() {
                    $(Some(stringify!($tag)) => serde_json::from_value(value).map(|v| Self::$tag(Box::new(v))).map_err(D::Error::custom),)*
                    other => Err(D::Error::custom(format!(concat!(stringify!($name), ": unknown type {:?}"), other))),
                }
            }
        }
        $(impl From<$type> for $name { fn from(value: $type) -> Self { Self::$tag(Box::new(value)) } })*
    };
}

use {wire_enum, wire_object, wire_union};
