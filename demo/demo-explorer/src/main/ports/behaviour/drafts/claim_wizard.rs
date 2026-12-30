// Capture trip costs and review an expense claim before sending it.
use mateu::prelude::*;
#[ui("/drafts", title = "Expense claim", wizard(progress = "bar"))]
#[derive(Default)]
pub struct ClaimWizard {
    #[field(step = 1, required)] purpose: String,
    #[field(step = 2)] hotel: f64,
    #[field(step = 2)] travel: f64,
    #[field(step = 3)] comments: String,
    #[field(step = 4, plain_text)] message: String,
}

impl Wizard for ClaimWizard {
    fn step_title(&self, n: i64) -> Option<String> {
        Some(["Trip", "Costs", "Review", "Sent"][(n - 1) as usize].into())
    }
}

#[actions]
impl ClaimWizard {
    #[wizard_completion("Send claim")]
    fn send(&mut self) { self.message = "Claim sent.".into(); }
}
