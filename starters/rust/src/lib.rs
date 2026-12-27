//! The application: which screens it has. `views.rs` and `products.rs` declare them.

mod products;
mod views;

use mateu::{BuildError, Mateu};

pub fn app() -> Result<Mateu, BuildError> {
    Mateu::new()
        .page::<views::Shell>()
        .page::<views::Home>()
        .page::<products::Products>()
        .page::<views::Contact>()
        .build()
}
