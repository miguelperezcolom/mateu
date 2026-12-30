// Serve the model on its own route alongside the YAML template.
use mateu::prelude::*;

#[ui("/models/guided-process-page", title = "Request a loan")]
#[derive(Default)]
pub struct LoanRequest {
    #[field(required)] artwork: String,
    #[field(required)] borrower: String,
    exhibition: String,
    #[field(date)] leaves: String,
    #[field(date)] returns: String,
    insurance_value: f64,
    courier: String,
}

#[actions]
impl LoanRequest {
    #[button("Request")]
    fn send(&self) -> Message {
        Message::success(format!("Loan of “{}” to {} requested", self.artwork, self.borrower))
    }
}
