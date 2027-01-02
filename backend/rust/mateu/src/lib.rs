//! Mateu for Rust: a struct is a screen, its fields are the form and its methods are the actions. The answer is
//! the JSON any Mateu renderer reads; there is no frontend code.
//!
//! ```
//! use mateu::prelude::*;
//!
//! #[ui("/hello", title = "Hello")]
//! #[derive(Default)]
//! struct Hello {
//!     #[field(required, section = "Identity")]
//!     name: String,
//! }
//!
//! #[actions]
//! impl Hello {
//!     #[button]
//!     fn greet(&self) -> Message {
//!         Message::new(format!("Hello {}", self.name))
//!     }
//! }
//!
//! let server = Mateu::new().page::<Hello>().build().unwrap();
//! # let _ = server;
//! ```
//! `mateu::axum::router(server)` serves it.

#![recursion_limit = "256"]

extern crate self as mateu;

#[cfg(feature = "axum")]
pub mod axum;
pub mod collection;
pub mod component;
pub mod context;
pub mod core;
#[cfg(feature = "chrono")]
mod dates;
pub mod definitions;
pub mod document;
pub mod editable;
pub mod effect;
pub mod export;
pub mod hooks;
pub mod http;
pub mod idempotency;
pub mod inbox;
pub mod listing;
pub mod live;
pub mod matrix;
pub mod meta;
mod model;
#[doc(hidden)]
pub mod probe;
pub mod push;
pub mod rest;
pub mod row_actions;
pub mod saved_views;
pub mod step_up;
pub mod uploads;
pub mod wire;
pub mod wizard;

pub use collection::{CollectionBadge, CollectionDetail};
pub use component::Component;
pub use context::{Identity, RequestContext};
pub use core::routes::Route;
pub use core::{BuildError, Mateu, MateuBuilder};
pub use document::{Document, DocumentRenderer, PageSetup};
pub use editable::EditableView;
pub use effect::{ActionError, Answers, Call, Effect, Forbidden, FromCall, IntoEffect, Message, Out, PageBanner, Pending, UiCommand, UserError};
pub use hooks::{AppPage, AppShell, LookupPage, MenuEntry, Page, RemoteMenu};
pub use live::Live;
pub use mateu_macros::{Choices, actions, model, ui};
pub use model::{AnyField, Facets, FieldValue, Model, Running};
pub use wizard::{Draftable, SkipButton, Wizard};

/// The examples of the README, compiled and run with the tests.
#[cfg(doctest)]
#[doc = include_str!("../README.md")]
struct Readme;

pub mod prelude {
    pub use crate::component::*;
    pub use crate::document::Document;
    pub use crate::effect::{ActionError, Call, Clicked, Effect, Event, Message, Opened, PageBanner, Parameters, Selected, UiCommand, UserError};
    pub use crate::export::ExportFormat;
    pub use crate::hooks::{AppPage, AppShell, LookupPage, MenuEntry, Page, RemoteMenu};
    pub use crate::inbox::{AppNotification, GlobalSearch, Notifications, SearchHit};
    pub use crate::listing::{
        AuditEntry, AuditFilters, Audited, Bar, Creatable, Crud, Deletable, Editable, Found, Hero, List, ListLook, Navigable, NoFilters, Offer, Query, Sort,
    };
    pub use crate::row_actions::{ColumnAction, ColumnActionGroup};
    pub use crate::{Choices, FieldValue, Identity, Mateu, RequestContext, actions, model, parts, ui, wire};
    pub use crate::{CollectionBadge, CollectionDetail, Draftable, EditableView, SkipButton, Wizard};
}

/// For the macros' output only.
#[doc(hidden)]
pub mod __private {
    pub use crate::core::request::final_address;
    pub use crate::model::model_to_wire;
    pub use crate::probe::{self, OneActionsBlockForEachType};
    pub use serde_json::Value;

    /// The value of an option, as written in an attribute, converted to the member it is for.
    #[diagnostic::on_unimplemented(message = "this option does not take a `{Self}`")]
    pub trait Assign<T> {
        fn assign(self) -> T;
    }
    macro_rules! assign {
        ($($from:ty => $($to:ty: $make:expr),+;)*) => {$($(
            impl Assign<$to> for $from {
                fn assign(self) -> $to {
                    #[allow(clippy::redundant_closure_call)]
                    ($make)(self)
                }
            }
        )+)*};
    }
    assign! {
        &str => String: String::from, Option<String>: |s: &str| Some(s.to_string()), Option<Value>: |s: &str| Some(Value::from(s));
        String => String: |s| s, Option<String>: Some;
        bool => bool: |b| b, Option<bool>: Some, Option<Value>: |b: bool| Some(Value::from(b));
        i32 => i64: i64::from, Option<i64>: |n: i32| Some(i64::from(n)), f64: f64::from, Option<f64>: |n: i32| Some(f64::from(n)),
            Option<u32>: |n: i32| u32::try_from(n).ok(), u32: |n: i32| u32::try_from(n).unwrap_or(0), Option<Value>: |n: i32| Some(Value::from(n));
        i64 => i64: |n| n, Option<i64>: Some, f64: |n: i64| n as f64, Option<f64>: |n: i64| Some(n as f64), Option<Value>: |n: i64| Some(Value::from(n));
        f64 => f64: |n| n, Option<f64>: Some, Option<Value>: |n: f64| Some(Value::from(n));
        &[&str] => Vec<String>: |list: &[&str]| list.iter().map(|s| s.to_string()).collect();
    }
    impl<const N: usize> Assign<Vec<String>> for [&str; N] {
        fn assign(self) -> Vec<String> {
            self.iter().map(|s| s.to_string()).collect()
        }
    }
    impl<const N: usize> Assign<Vec<(String, String)>> for [(&str, &str); N] {
        fn assign(self) -> Vec<(String, String)> {
            self.iter().map(|(a, b)| (a.to_string(), b.to_string())).collect()
        }
    }
}
