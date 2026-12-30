// The overview stays in view under the loan title.
use mateu::prelude::*;

#[ui("/loan-summary")]
#[derive(Default)]
pub struct LoanSummary {}

impl Page for LoanSummary {
    fn component(&self) -> Option<Component> {
        Some(FoldoutLayout::new(Text::new("On loan to Paris")).header_title("Loan 42").into())
    }
}
