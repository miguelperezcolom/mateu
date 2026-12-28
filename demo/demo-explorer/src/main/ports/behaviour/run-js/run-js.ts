// The client skips this action unless the host has explicitly enabled RunJS.
import { actionOptions, button, title, ui } from "@mateu-io/server";

@ui("run-js")
@title("RunJS")
export class RunJsDemo {
  note = "untouched";

  @button("Change the note with JS")
  @actionOptions({ js: "state.note = 'changed by RunJS'" })
  changeNote() {}
}
