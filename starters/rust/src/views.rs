//! The whole UI: a struct is a screen, its fields are the form and its methods are the buttons.

use crate::products::Products;
use mateu::prelude::*;

/// The app shell: its menu.
#[ui("", app = "My app")]
#[derive(Default)]
pub struct Shell {}

#[actions]
impl Shell {
    #[menu_item("Home", view = Home)]
    fn home(&self) {}

    #[menu_item("Products", view = Products)]
    fn products(&self) {}

    #[menu_item("Contact", view = Contact)]
    fn contact(&self) {}
}

/// The home page.
#[ui("/home", title = "My app")]
pub struct Home {
    #[field(plain_text)]
    welcome: String,
    #[field(plain_text)]
    next: String,
}

impl Default for Home {
    fn default() -> Self {
        Self {
            welcome: "A list with its search and its forms, derived from one struct: open Products. Contact is a form with a button.".into(),
            next: "Write a struct for your next screen, add it in lib.rs and give Shell a menu item for it.".into(),
        }
    }
}

#[derive(Debug, Clone, Copy, Default, Choices)]
pub enum Topic {
    #[default]
    Booking,
    Invoice,
    SomethingElse,
}

/// A form.
#[ui("/contact", title = "Contact")]
#[derive(Default)]
pub struct Contact {
    #[field(required)]
    name: String,
    #[field(
        required,
        stereotype = "email",
        pattern(regexp = r"^[^@\s]+@[^@\s]+$", message = "Not an email address")
    )]
    email: String,
    topic: Topic,
    #[field(required, multiline, length(max = 500))]
    message: String,
}

#[actions]
impl Contact {
    /// Runs only when the form is right: what is required is there and what was typed can be read.
    #[button]
    fn send(&mut self) -> Message {
        let thanks = format!("Thank you, {}: we will write to {}", self.name, self.email);
        *self = Self::default();
        Message::new(thanks)
    }
}
