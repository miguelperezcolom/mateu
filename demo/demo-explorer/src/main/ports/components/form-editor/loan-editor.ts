// The editor starts with one text field for the borrowing museum.
import { FormEditor, ui } from "@mateu-io/server";

@ui("loan-editor")
export class LoanEditor {
  component() {
    return new FormEditor({
      value: "{\"name\":\"Loan\",\"fields\":[{\"id\":\"museum\",\"label\":\"Museum\",\"dataType\":\"string\"}]}",
    });
  }
}
