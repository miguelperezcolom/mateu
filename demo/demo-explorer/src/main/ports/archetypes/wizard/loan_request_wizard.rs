// Insurance applies to international loans only.
use mateu::prelude::*;

#[derive(Choices, Clone, Debug)]
enum Scope { National, International }

#[ui("/wizard", title = "Request a loan", wizard(progress = "rail"))]
pub struct LoanRequestWizard {
    #[field(step = 1, required)] artwork: String,
    #[field(step = 1)] scope: Scope,
    #[field(step = 2, required)] institution: String,
    #[field(step = 2)] contact_email: String,
    #[field(step = 3, required)] insurer: String,
    #[field(step = 3)] policy_number: String,
    #[field(step = 4)] notes: String,
    #[field(step = 5)] result: String,
}

impl Default for LoanRequestWizard {
    fn default() -> Self {
        Self { artwork: "Water Lilies".into(), scope: Scope::National, institution: String::new(),
            contact_email: String::new(), insurer: String::new(), policy_number: String::new(),
            notes: String::new(), result: String::new() }
    }
}

impl Wizard for LoanRequestWizard {
    fn step_title(&self, n: i64) -> Option<String> {
        Some(["Artwork", "Borrower", "Insurance", "Notes", "Done"][(n - 1) as usize].into())
    }
    fn step_applies(&self, n: i64) -> bool {
        n != 3 || matches!(self.scope, Scope::International)
    }
    fn step_skippable(&self, n: i64) -> bool { n == 4 }
    fn before_step(&mut self, from: i64, _: i64) -> Option<Effect> {
        (from == 2 && self.institution.to_lowercase().contains("blocked"))
            .then(|| Message::error("That institution is not on the lenders' register").into())
    }
}

#[actions]
impl LoanRequestWizard {
    #[wizard_completion("Send request")]
    fn send(&mut self) {
        self.result = format!("Request sent: “{}” to {}.", self.artwork, self.institution);
    }
}
