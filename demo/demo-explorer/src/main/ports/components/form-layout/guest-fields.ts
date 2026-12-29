// Two columns keep the guest and room side by side.
import { formLayout, title, ui } from "@mateu-io/server";

@ui("guest-fields")
@title("Registration")
@formLayout({ columns: 2 })
export class GuestFields {
  guest = "Ada Lovelace";
  room = "102";
}
