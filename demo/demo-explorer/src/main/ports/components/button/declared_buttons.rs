//! The Rust twin (mateu crate): a `#[toolbar]` method is a button that runs it.
use mateu::prelude::*;

#[ui("/declared-buttons", title = "Buttons")]
#[derive(Default)]
pub struct DeclaredButtons;

#[actions]
impl DeclaredButtons {
    #[toolbar(button_style = "primary", order = 1)]
    fn say_hello(&self) -> Message {
        let now = chrono::Local::now().format("%H:%M:%S");
        Message::success(format!("Hello! It is {now}"))
    }
    #[toolbar(color = "warning", order = 2)]
    fn warn_me(&self) -> Message {
        Message::warning("This is a warning toast")
    }
    #[toolbar(color = "error", order = 3)]
    fn fail(&self) -> Message {
        Message::error("Errors stay until you close them")
    }
    #[toolbar(group = "save", group_primary = true, button_style = "primary", order = 4)]
    fn save(&self) -> Message {
        Message::success("Saved")
    }
    #[toolbar(group = "save", order = 5)]
    fn save_as_draft(&self) -> Message {
        Message::success("Saved as a draft")
    }
    #[toolbar("CSV", group = "Export", order = 6)]
    fn export_csv(&self) -> Message {
        Message::success("Exported to CSV")
    }
    #[toolbar("PDF", group = "Export", order = 7)]
    fn export_pdf(&self) -> Message {
        Message::success("Exported to PDF")
    }
}
