// The client skips this action unless the host has explicitly enabled RunJS.
using Mateu.Uidl;

[UI("run-js"), Title("RunJS")]
public class RunJsDemo
{
    public string Note { get; set; } = "untouched";

    [Button("Change the note with JS"), ActionOptions(Js = "state.note = 'changed by RunJS'")]
    public void ChangeNote() {}
}
