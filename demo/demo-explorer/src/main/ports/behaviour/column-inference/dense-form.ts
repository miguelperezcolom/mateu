// Use one column for six contact fields.
import { formLayout, title, ui } from "@mateu-io/server";

@ui("dense-form")
@title("Dense form — labels aside")
@formLayout({ columns: 1 })
export class DenseForm {
  name = "";
  email = "";
  phone = "";
  company = "";
  city = "";
  country = "";
}
