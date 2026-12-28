// The field holds the message and its marker sets the tone.
using Mateu.Uidl;

[UI("desk-notices"), Title("Front desk")]
public class DeskNotices
{
    [Notice(Theme = "info")]
    public string Arrivals { get; set; } = "42 arrivals today";

    [Notice(Theme = "warning")]
    public string Rooms { get; set; } = "3 rooms need cleaning";
}
