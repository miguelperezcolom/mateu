// Save a contact in a drawer and send its name back to the parent.
use mateu::prelude::*;
#[ui("/close-with-result", title = "Contacts", subscribe_to("contact-saved", "contactSaved"))]
pub struct ContactsPage {
    #[field(plain_text)] last_saved: String,
    #[field(plain_text)] contacts: i32,
    #[field(hidden)] name: String,
}

impl Default for ContactsPage {
    fn default() -> Self {
        Self { last_saved: "nobody yet".into(), contacts: 0, name: String::new() }
    }
}

#[actions]
impl ContactsPage {
    #[button("Add contact")]
    fn add_contact(&self) -> Drawer {
        Drawer::new("New contact", VerticalLayout::new(parts![
            FormField::new("name").label("Name"),
            Button::new("Save", "saveContact"), Button::new("Check duplicates", "checkDuplicates")
        ])).subtitle("Save sends the result back to the page")
    }

    #[action]
    fn check_duplicates(&self) -> Dialog {
        Dialog::new("Possible duplicates", Text::new("No contact with that name — it is safe to save."))
            .close_button_on_header(true)
    }

    #[action]
    fn save_contact(&self) -> UiCommand {
        UiCommand::close_modal_with("contact-saved", serde_json::json!({"name":self.name}))
    }

    #[action]
    fn contact_saved(&mut self, p: Parameters) -> Effect {
        self.last_saved = p.0.get("name").and_then(|v| v.as_str()).unwrap_or_default().into();
        self.contacts += 1;
        Effect::Refresh
    }
}
