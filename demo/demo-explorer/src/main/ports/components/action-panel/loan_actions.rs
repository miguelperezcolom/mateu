// The panel groups actions for a single loan.
use mateu::prelude::*;

#[ui("/loan-actions")]
#[derive(Default)]
pub struct LoanActions {}

impl Page for LoanActions {
    fn component(&self) -> Option<Component> {
        Some(ActionPanel::new(vec![wire::ActionPanelCategoryDto::new().title("Loans")
            .actions(vec![wire::ActionPanelItemDto::new().label("Check status").action_id("checkStatus")])])
            .label("Loan actions").into())
    }
}

#[actions]
impl LoanActions {
    #[action]
    fn check_status(&self) -> Message {
        Message::new("Approved")
    }
}
