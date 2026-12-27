//! The application: which screens it has. `views.rs` declares them.

mod views;

use mateu::{BuildError, Mateu};

pub fn app() -> Result<Mateu, BuildError> {
    Mateu::new()
        .page::<views::Shell>()
        .page::<views::Home>()
        .page::<views::Contact>()
        .build()
}
