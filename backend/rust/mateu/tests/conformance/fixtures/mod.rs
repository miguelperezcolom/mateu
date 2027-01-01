//! The screens of the corpus, one type per case, with the names, routes and values of the other backends'. One file
//! per area: a new family of screens is a new file and a line in `areas!`.

/// `fresh!(Page { name = "Ada", age = 36 })`: the values a page starts with.
macro_rules! fresh {
    ($page:ident { $($field:ident = $value:expr),* $(,)? }) => {
        impl Default for $page {
            fn default() -> Self {
                Self { $($field: ($value).into()),* }
            }
        }
    };
}

/// `cases! { "simple-form" => SimpleForm, … }`, and after a `;` the pages that are there and have no case.
macro_rules! cases {
    ($($case:literal => $page:ident),* $(,)? $(; $($other:ident),* $(,)?)?) => {
        pub fn page_of(case: &str) -> Option<&'static str> {
            match case {
                $($case => Some(stringify!($page)),)*
                _ => None,
            }
        }
        #[allow(unused_mut)]
        pub fn pages(mut mateu: mateu::MateuBuilder) -> mateu::MateuBuilder {
            $(mateu = mateu.page::<$page>();)*
            $($(mateu = mateu.page::<$other>();)*)?
            mateu
        }
    };
}

macro_rules! areas {
    ($($area:ident)*) => {
        $(pub mod $area;)*
        /// The name of the page a case is about.
        pub fn page_of(case: &str) -> Option<&'static str> {
            None$(.or_else(|| $area::page_of(case)))*
        }
        pub fn pages(mateu: mateu::MateuBuilder) -> mateu::MateuBuilder {
            $(let mateu = $area::pages(mateu);)*
            mateu
        }
    };
}

areas! { actions app components forms header listings nested definitions routed }

/// What does not pass yet, each area with its own.
pub const KNOWN_GAPS: &[&str] = &[];

/// Parts that come after the page, and the row buttons (ColumnAction) of a list: only the reference backend answers them.
pub const PENDING: &[&str] =
    &["form-grid-row-action", "deferred-card", "deferred-column", "deferred-column-batch", "deferred-column-stale", "deferred-hidden", "deferred-yaml-page"];
