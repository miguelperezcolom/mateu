// Mark room 214 clean and offer to restore its previous status.
import { type ActionRequest, Message, action, button, title, ui } from "@mateu-io/server";

let room214 = "Dirty";

@ui("housekeeping")
@title("Housekeeping")
export class HousekeepingBoard {
  @button("Success")
  success() { return new Message("Room 118 inspected"); }

  @button("Error")
  error() { return Message.error("The minibar sensor of 214 is offline"); }

  @button("Mark clean")
  markClean() {
    room214 = "Clean";
    return Message.undoable("Room 214 marked clean", "restore", { status: "Dirty" });
  }
  @action()
  restore(request: ActionRequest) {
    room214 = String(request.parameters["status"]);
    return new Message(`Room 214 is ${room214} again`);
  }
}
