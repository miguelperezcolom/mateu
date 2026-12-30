// The fallback appears when the content service has no announcement.
using Mateu.Uidl;

[UI("museum-hours"), Title("Opening hours")]
public class MuseumHours
{
    [ContentSlot(Key = "museum.visit.hours", Fallback = "Open until 18:00")]
    public string Hours { get; set; } = "";
}
