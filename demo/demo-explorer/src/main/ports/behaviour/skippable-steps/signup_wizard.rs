// Reject admin and let the visitor skip interests.
use mateu::prelude::*;

#[ui("/skippable-steps", title = "Sign up", wizard(progress = "bar"))]
pub struct SignupWizard {
    #[field(step = 1, required)] user_name: String,
    #[field(step = 2, required)] topics: String,
    #[field(step = 3)] accept_terms: bool,
    #[field(step = 4, plain_text)] message: String,
}

impl Default for SignupWizard {
    fn default() -> Self {
        Self {
            user_name: "".into(),
            topics: "".into(),
            accept_terms: true,
            message: "".into(),
        }
    }
}

impl Wizard for SignupWizard {
    fn step_title(&self, n: i64) -> Option<String> {
        Some(["Account", "Interests", "Finish", "Welcome"][(n - 1) as usize].into())
    }
    fn step_skippable(&self, n: i64) -> bool { n == 2 }
    fn before_step(&mut self, from: i64, _: i64) -> Option<Effect> {
        (from == 1 && self.user_name.eq_ignore_ascii_case("admin"))
            .then(|| Message::error("'admin' is reserved — pick another user name").into())
    }
}

#[actions]
impl SignupWizard {
    #[wizard_completion("Create account")]
    fn create(&mut self) {
        self.message = "Welcome aboard!".into();
    }
}
