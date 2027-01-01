//! How a macro asks whether a type implements an optional trait.
//!
//! `(&Probe::<T>::NEW).app(value)` resolves to `WithApp` when `T: AppPage`, and one reference later to `NoApp`
//! otherwise: method lookup tries the first before the second. It works because the macro writes `T`'s name.

use crate::effect::Call;
use crate::meta::ActionMeta;
use crate::model::Running;
use crate::{AppPage, Page, RequestContext};
use serde_json::Value;
use std::marker::PhantomData;

/// The methods of a type, written by `#[actions]`. Its name is what the compiler says of a second block.
pub trait OneActionsBlockForEachType {
    fn actions() -> Vec<ActionMeta>;
    fn run<'a>(&'a mut self, id: &'a str, call: &'a Call) -> Running<'a>;
    fn read(&self, id: &str) -> Option<Value>;
}

pub struct Probe<T>(PhantomData<T>);

impl<T> Probe<T> {
    pub const NEW: Self = Self(PhantomData);
}

pub trait WithActions<T> {
    fn actions(&self) -> Vec<ActionMeta>;
    fn run<'a>(&self, value: &'a mut T, id: &'a str, call: &'a Call) -> Running<'a>;
    fn read(&self, value: &T, id: &str) -> Option<Value>;
}
impl<T: OneActionsBlockForEachType> WithActions<T> for Probe<T> {
    fn actions(&self) -> Vec<ActionMeta> {
        T::actions()
    }
    fn run<'a>(&self, value: &'a mut T, id: &'a str, call: &'a Call) -> Running<'a> {
        value.run(id, call)
    }
    fn read(&self, value: &T, id: &str) -> Option<Value> {
        value.read(id)
    }
}
pub trait NoActions<T> {
    fn actions(&self) -> Vec<ActionMeta> {
        vec![]
    }
    fn run<'a>(&self, _: &'a mut T, _: &'a str, _: &'a Call) -> Running<'a> {
        Box::pin(async { None })
    }
    fn read(&self, _: &T, _: &str) -> Option<Value> {
        None
    }
}
impl<T> NoActions<T> for &Probe<T> {}

struct Plain;
impl Page for Plain {}

pub trait WithHooks<T> {
    fn hooks<'a>(&self, value: &'a T) -> &'a dyn Page;
    fn open(&self, value: &mut T, request: &RequestContext);
}
impl<T: Page> WithHooks<T> for Probe<T> {
    fn hooks<'a>(&self, value: &'a T) -> &'a dyn Page {
        value
    }
    fn open(&self, value: &mut T, request: &RequestContext) {
        value.opened(request)
    }
}
pub trait NoHooks<T> {
    fn hooks<'a>(&self, _: &'a T) -> &'a dyn Page {
        &Plain
    }
    fn open(&self, _: &mut T, _: &RequestContext) {}
}
impl<T> NoHooks<T> for &Probe<T> {}

pub trait WithText<T> {
    fn says_its_name(&self) -> bool;
    fn text(&self, value: &T) -> Option<String>;
}
impl<T: std::fmt::Display> WithText<T> for Probe<T> {
    fn says_its_name(&self) -> bool {
        true
    }
    fn text(&self, value: &T) -> Option<String> {
        Some(value.to_string())
    }
}
pub trait NoText<T> {
    fn says_its_name(&self) -> bool {
        false
    }
    fn text(&self, _: &T) -> Option<String> {
        None
    }
}
impl<T> NoText<T> for &Probe<T> {}

/// A member of `Facets`: the trait a user implements, and its probe.
macro_rules! facet {
    ($member:ident: $with:ident / $without:ident, $user:path => $erased:path) => {
        pub trait $with<T> {
            fn $member<'a>(&self, value: &'a T) -> Option<&'a dyn $erased>;
        }
        impl<T: $user> $with<T> for Probe<T> {
            fn $member<'a>(&self, value: &'a T) -> Option<&'a dyn $erased> {
                Some(value)
            }
        }
        pub trait $without<T> {
            fn $member<'a>(&self, _: &'a T) -> Option<&'a dyn $erased> {
                None
            }
        }
        impl<T> $without<T> for &Probe<T> {}
    };
}

facet!(app: WithApp / NoApp, AppPage => AppPage);
facet!(listing: WithListing / NoListing, crate::listing::List => crate::listing::AnyListing);
facet!(crud: WithCrud / NoCrud, crate::listing::Crud => crate::listing::AnyCrud);
facet!(navigable: WithNavigable / NoNavigable, crate::listing::Navigable => crate::listing::AnyNavigable);
facet!(editable: WithEditable / NoEditable, crate::listing::Editable => crate::listing::AnyEditable);
facet!(creatable: WithCreatable / NoCreatable, crate::listing::Creatable => crate::listing::AnyCreatable);
facet!(deletable: WithDeletable / NoDeletable, crate::listing::Deletable => crate::listing::AnyDeletable);
facet!(audited: WithAudited / NoAudited, crate::listing::Audited => crate::listing::AnyAudited);
facet!(wizard: WithWizard / NoWizard, crate::wizard::Wizard => crate::wizard::Wizard);
facet!(draftable: WithDraftable / NoDraftable, crate::wizard::Draftable => crate::wizard::AnyDraftable);
facet!(editable_view: WithEditableView / NoEditableView, crate::editable::AnyEditableView => crate::editable::AnyEditableView);
facet!(collection: WithCollection / NoCollection, crate::collection::AnyCollection => crate::collection::AnyCollection);
facet!(notifications: WithNotifications / NoNotifications, crate::inbox::Notifications => crate::inbox::AnyNotifications);
facet!(global_search: WithGlobalSearch / NoGlobalSearch, crate::inbox::GlobalSearch => crate::inbox::AnyGlobalSearch);

pub trait WithSteps<T> {
    fn steps<'a>(&self, value: &'a mut T) -> Option<&'a mut dyn crate::wizard::Wizard>;
}
impl<T: crate::wizard::Wizard> WithSteps<T> for Probe<T> {
    fn steps<'a>(&self, value: &'a mut T) -> Option<&'a mut dyn crate::wizard::Wizard> {
        Some(value)
    }
}
pub trait NoSteps<T> {
    fn steps<'a>(&self, _: &'a mut T) -> Option<&'a mut dyn crate::wizard::Wizard> {
        None
    }
}
impl<T> NoSteps<T> for &Probe<T> {}

/// The traits of the probes, with no name: what the macros import, so nothing of theirs can take the place of a type
/// of the application (a struct called `Probe`, or `Page`, is the application's).
pub mod traits {
    pub use super::{
        NoActions as _, NoApp as _, NoAudited as _, NoCollection as _, NoCreatable as _, NoCrud as _, NoDeletable as _, NoDraftable as _, NoEditable as _,
        NoEditableView as _, NoGlobalSearch as _, NoHooks as _, NoListing as _, NoNavigable as _, NoNotifications as _, NoSteps as _, NoText as _,
        NoWizard as _, WithActions as _, WithApp as _, WithAudited as _, WithCollection as _, WithCreatable as _, WithCrud as _, WithDeletable as _,
        WithDraftable as _, WithEditable as _, WithEditableView as _, WithGlobalSearch as _, WithHooks as _, WithListing as _, WithNavigable as _,
        WithNotifications as _, WithSteps as _, WithText as _, WithWizard as _,
    };
}
