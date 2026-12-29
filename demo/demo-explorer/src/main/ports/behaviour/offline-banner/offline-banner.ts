// Ping the server again after reconnecting.
import { Message, button, title, ui } from "@mateu-io/server";

@ui("offline-banner")
@title("Talk to the server")
export class ConnectionCheck {

  @button()
  ping() { return Message.success("The server answered at " + new Date().toISOString().slice(11, 19)); }
}
