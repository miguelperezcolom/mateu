//! The access tables all the backends share: `conformance/who-sees-what` and `conformance/lists-in-tabs`. Each module
//! says which TypeScript test walks its table; `journey` and `forged-scope` are in `tests/lists.rs`.

mod addresses;
mod kinds;
mod locks;
mod parts;
mod places;
mod support;
mod tabs;
mod ways;
