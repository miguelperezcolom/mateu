// The client skips this action unless the host has explicitly enabled RunJS.
use mateu::prelude::*;

#[ui("/run-js", title = "RunJS")]
pub struct RunJsDemo {
    note: String,
}

impl Default for RunJsDemo {
    fn default() -> Self {
        Self {
            note: "untouched".into(),
        }
    }
}

#[actions]
impl RunJsDemo {
    #[button("Change the note with JS")]
    #[action(js = "state.note = 'changed by RunJS'")]
    fn change_note(&self) {}
}
