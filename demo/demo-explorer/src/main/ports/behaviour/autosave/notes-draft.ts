// Save once after 800 ms of inactivity and show the latest character count.
import { autoSave, readOnly, stereotype, title, ui } from "@mateu-io/server";

@ui("notes-draft")
@title("Notes")
@autoSave({ debounceMillis: 800, action: "save" })
export class NotesDraft {
  @stereotype("textarea") notes = "";
  @readOnly() lastSaved = "never";
  @readOnly() saves = 0;

  save() {
    this.saves++;
    const time = new Date().toISOString().slice(11, 19);
    this.lastSaved = time + " (" + this.notes.length + " chars)";
    return this;
  }
}
