// The editor starts with one text field for the borrowing museum.
use mateu::prelude::*;

#[ui("/loan-editor")]
#[derive(Default)]
pub struct LoanEditor {}

impl Page for LoanEditor {
    fn component(&self) -> Option<Component> {
        Some(FormEditor::new("{\"name\":\"Loan\",\"fields\":[{\"id\":\"museum\",\"label\":\"Museum\",\"dataType\":\"string\"}]}").into())
    }
}
