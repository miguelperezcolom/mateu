// The notification gives a short update about a loan.
use mateu::prelude::*;

#[ui("/loan-notice")]
#[derive(Default)]
pub struct LoanNotice {}

impl Page for LoanNotice {
    fn component(&self) -> Option<Component> {
        Some(Notification::new("Loan 42", "Approved").into())
    }
}
