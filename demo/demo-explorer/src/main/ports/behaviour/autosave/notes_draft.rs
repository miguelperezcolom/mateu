// Save once after 800 ms of inactivity and show the latest character count.
use mateu::prelude::*;

#[ui("/notes-draft", title = "Notes", auto_save("save", debounce_millis = 800))]
pub struct NotesDraft {
    #[field(stereotype = "textarea")] notes: String,
    #[field(read_only)] last_saved: String,
    #[field(read_only)] saves: i64,
}

impl Default for NotesDraft {
    fn default() -> Self {
        Self {
            notes: "".into(),
            last_saved: "never".into(),
            saves: 0,
        }
    }
}

#[actions]
impl NotesDraft {
    #[handler]
    fn save(&mut self) -> Effect {
        let now = std::time::SystemTime::now();
        let seconds = now.duration_since(std::time::UNIX_EPOCH).unwrap_or_default().as_secs();
        self.saves += 1;
        self.last_saved = format!("{:02}:{:02}:{:02} ({} chars)",
            seconds / 3600 % 24, seconds / 60 % 60, seconds % 60, self.notes.encode_utf16().count());
        Effect::Refresh
    }
}
