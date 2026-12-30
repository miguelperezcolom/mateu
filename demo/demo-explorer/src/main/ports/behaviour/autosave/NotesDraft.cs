// Save once after 800 ms of inactivity and show the latest character count.
using Mateu.Uidl;

[UI("notes-draft"), Title("Notes"), AutoSave(DebounceMillis = 800)]
public class NotesDraft
{
    [Stereotype("textarea")] public string Notes { get; set; } = "";
    [ReadOnly] public string LastSaved { get; set; } = "never";
    [ReadOnly] public int Saves { get; set; }

    [Action]
    public NotesDraft Save()
    {
        Saves++;
        LastSaved = $"{DateTime.UtcNow:HH:mm:ss} ({Notes.Length} chars)";
        return this;
    }
}
