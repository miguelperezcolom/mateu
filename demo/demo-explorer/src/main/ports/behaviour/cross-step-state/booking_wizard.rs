// Summarize answers from all three steps.
use mateu::prelude::*;

#[derive(Choices, Clone, Debug)]
enum RoomType { Single, Double, Suite }

#[ui("/cross-step-state", title = "Room booking", wizard(progress = "bar"))]
pub struct BookingWizard {
    #[field(step = 1, required)] name: String,
    #[field(step = 2, required)] room: RoomType,
    #[field(step = 2, required)] nights: i64,
    #[field(step = 3)] breakfast: bool,
    #[field(step = 4, plain_text)] summary: String,
}

impl Default for BookingWizard {
    fn default() -> Self {
        Self {
            name: "".into(),
            room: RoomType::Double,
            nights: 2,
            breakfast: false,
            summary: "".into(),
        }
    }
}

impl Wizard for BookingWizard {
    fn step_title(&self, n: i64) -> Option<String> {
        Some(["Guest", "Stay", "Extras", "Confirmation"][(n - 1) as usize].into())
    }
}

#[actions]
impl BookingWizard {
    #[wizard_completion("Book")]
    fn book(&mut self) {
        self.summary = format!("{}: {} nights in a {} room{}", self.name, self.nights,
            format!("{:?}", self.room).to_lowercase(),
            if self.breakfast { ", breakfast included." } else { ", no breakfast." });
    }
}
