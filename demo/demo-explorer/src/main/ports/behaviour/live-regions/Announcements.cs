// Use an assertive announcement only when speech must be interrupted.
using Mateu.Uidl;

[UI("live-regions"), Title("Announcements")]
public class Announcements
{
    [Button] public FlowStep AnnounceSaved() => new Announce("Three records were archived");

    [Button] public FlowStep AnnounceUrgent() =>
        new Announce("The connection to the payment service was lost", Assertive: true);

    [Button] public Message ShowAnError() => Message.Error("The export failed: the disk is full");
}
