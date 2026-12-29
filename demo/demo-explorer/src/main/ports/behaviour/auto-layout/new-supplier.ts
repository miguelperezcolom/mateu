// The required fields stay visible when the optional fields collapse.
import { title, ui, autoLayout, multiline, required } from "@mateu-io/server";

@ui("new-supplier")
@title("New supplier")
@autoLayout()
export class NewSupplierForm {
  @required() name = "";
  @required() email = "";
  @required() phone = "";
  @multiline() deliveryNotes = "";
  @multiline() billingNotes = "";
  @multiline() internalNotes = "";
  @multiline() certifications = "";
  website = "";
}
