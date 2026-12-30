// The field holds the message and its marker sets the tone.
import { notice, title, ui } from "@mateu-io/server";

@ui("desk-notices")
@title("Front desk")
export class DeskNotices {
  @notice({ theme: "info" }) arrivals = "42 arrivals today";
  @notice({ theme: "warning" }) rooms = "3 rooms need cleaning";
}
