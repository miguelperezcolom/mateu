// The loan status stays visible after the notification disappears.
use mateu::prelude::*;

#[ui("/loan-notice")]
#[derive(Default)]
pub struct LoanNotice {}

impl Page for LoanNotice {
    fn component(&self) -> Option<Component> {
        Some(HorizontalLayout::new(parts![
            Text::new("Loan 42 · Approved"),
            Notification::new("Loan 42", "Approved"),
        ]).spacing(true).into())
    }
}
