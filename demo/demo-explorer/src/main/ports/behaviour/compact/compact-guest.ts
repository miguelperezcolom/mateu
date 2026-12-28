// Keep the guest details together in a compact form.
import { compact, date, title, ui } from "@mateu-io/server";

@ui("compact-guest")
@title("Guest — compact")
@compact()
export class CompactGuestForm {
  name = "Ada Lovelace";
  email = "ada@example.com";
  @date() arrival = "2026-12-20";
  room = "214";
}
